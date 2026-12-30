import base64
import binascii
import json
import logging
import os
from datetime import datetime, timezone
from functools import lru_cache
from typing import Any

from azure.core.exceptions import ResourceNotFoundError
from azure.data.tables import TableServiceClient
from azure.identity import DefaultAzureCredential
from azure.storage.blob import BlobServiceClient, ContentSettings
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .security import (
    MAX_FILE_BYTES,
    decode_principal_header,
    owner_partition,
    safe_filename,
    valid_file_content,
    valid_record,
)

MAX_REQUEST_BYTES = 12 * 1024 * 1024
ALLOWED_STORES = frozenset({"properties", "rooms", "items", "projects", "alerts"})
OWNER_OBJECT_ID = os.getenv("OWNER_OBJECT_ID", "")
DATA_TABLE_NAME = os.getenv("DATA_TABLE_NAME", "HomeAssetRecords")
BLOB_CONTAINER_NAME = os.getenv("BLOB_CONTAINER_NAME", "homeasset-files")
WEB_ROOT = os.getenv("WEB_ROOT", "/app/web")

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
logging.basicConfig(
    level=logging.INFO, format="%(asctime)s | %(levelname)s | %(message)s"
)


@lru_cache(maxsize=1)
def credential() -> DefaultAzureCredential:
    return DefaultAzureCredential(
        managed_identity_client_id=os.getenv("AZURE_CLIENT_ID")
    )


@lru_cache(maxsize=1)
def table_client():
    endpoint = os.getenv("TABLE_ENDPOINT")
    if not endpoint:
        raise RuntimeError("TABLE_ENDPOINT is not configured")
    service = TableServiceClient(endpoint=endpoint, credential=credential())
    return service.get_table_client(DATA_TABLE_NAME)


@lru_cache(maxsize=1)
def blob_service() -> BlobServiceClient:
    endpoint = os.getenv("BLOB_ENDPOINT")
    if not endpoint:
        raise RuntimeError("BLOB_ENDPOINT is not configured")
    return BlobServiceClient(account_url=endpoint, credential=credential())


def api_response(payload: Any, status_code: int = 200) -> JSONResponse:
    return JSONResponse(
        payload,
        status_code=status_code,
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


def get_owner(request: Request) -> str:
    principal = decode_principal_header(request.headers.get("x-ms-client-principal"))
    partition = owner_partition(principal, OWNER_OBJECT_ID)
    if partition is None:
        raise HTTPException(status_code=403, detail="forbidden")
    return partition


def row_key(store: str, record_id: str) -> str:
    return f"{store}~{record_id}"


def now_utc() -> str:
    return datetime.now(timezone.utc).isoformat()


def valid_record_id(record_id: str) -> bool:
    return valid_record("items", record_id, {"id": record_id})


async def json_body(request: Request) -> dict[str, Any]:
    content_length = request.headers.get("content-length")
    if content_length and int(content_length) > MAX_REQUEST_BYTES:
        raise HTTPException(status_code=413, detail="request_too_large")
    body = await request.body()
    if len(body) > MAX_REQUEST_BYTES:
        raise HTTPException(status_code=413, detail="request_too_large")
    try:
        value = json.loads(body)
    except (ValueError, json.JSONDecodeError) as error:
        raise HTTPException(status_code=400, detail="invalid_json") from error
    if not isinstance(value, dict):
        raise HTTPException(status_code=400, detail="object_required")
    return value


@app.middleware("http")
async def response_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault(
        "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
    )
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "private, no-store"
    return response


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "healthy", "service": "homeasset"}


@app.get("/api/v1/snapshot")
def get_snapshot(request: Request) -> JSONResponse:
    owner = get_owner(request)
    try:
        records = []
        files = []
        for entity in table_client().query_entities(
            query_filter=f"PartitionKey eq '{owner}'"
        ):
            value = json.loads(entity["Data"])
            store, _, record_id = entity["RowKey"].partition("~")
            if store == "files":
                value.pop("blobName", None)
                value["updatedAt"] = entity.get("UpdatedAt", value.get("createdAt", ""))
                files.append(value)
            elif store in ALLOWED_STORES:
                records.append(
                    {
                        "store": store,
                        "id": record_id,
                        "record": value,
                        "updatedAt": entity.get("UpdatedAt", ""),
                    }
                )
        return api_response({"records": records, "files": files})
    except Exception as error:
        logging.exception("HomeAsset snapshot read failed")
        raise HTTPException(status_code=503, detail="storage_unavailable") from error


@app.delete("/api/v1/snapshot")
def delete_snapshot(request: Request) -> JSONResponse:
    owner = get_owner(request)
    try:
        table = table_client()
        entities = list(table.query_entities(query_filter=f"PartitionKey eq '{owner}'"))
        for entity in entities:
            store, _, _ = entity["RowKey"].partition("~")
            if store == "files":
                metadata = json.loads(entity["Data"])
                blob_name = metadata.get("blobName")
                if isinstance(blob_name, str) and blob_name.startswith(f"{owner}/"):
                    try:
                        blob_service().get_blob_client(
                            container=BLOB_CONTAINER_NAME, blob=blob_name
                        ).delete_blob(delete_snapshots="include")
                    except ResourceNotFoundError:
                        pass
            table.delete_entity(partition_key=owner, row_key=entity["RowKey"])
        return api_response({"deleted": len(entities)})
    except Exception as error:
        logging.exception("HomeAsset owner data delete failed")
        raise HTTPException(status_code=503, detail="storage_unavailable") from error


@app.put("/api/v1/records/{store}/{record_id}")
async def put_record(store: str, record_id: str, request: Request) -> JSONResponse:
    owner = get_owner(request)
    payload = await json_body(request)
    if not valid_record(store, record_id, payload):
        raise HTTPException(status_code=400, detail="invalid_record")
    try:
        table_client().upsert_entity(
            {
                "PartitionKey": owner,
                "RowKey": row_key(store, record_id),
                "Data": json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
                "UpdatedAt": now_utc(),
            }
        )
        return api_response({"saved": True})
    except Exception as error:
        logging.exception("HomeAsset record write failed")
        raise HTTPException(status_code=503, detail="storage_unavailable") from error


@app.delete("/api/v1/records/{store}/{record_id}")
def delete_record(store: str, record_id: str, request: Request) -> JSONResponse:
    owner = get_owner(request)
    if store not in ALLOWED_STORES or not valid_record_id(record_id):
        raise HTTPException(status_code=400, detail="invalid_record")
    try:
        table_client().delete_entity(
            partition_key=owner, row_key=row_key(store, record_id)
        )
        return api_response({"deleted": True})
    except ResourceNotFoundError:
        return api_response({"deleted": True})
    except Exception as error:
        logging.exception("HomeAsset record delete failed")
        raise HTTPException(status_code=503, detail="storage_unavailable") from error


@app.put("/api/v1/files/{file_id}")
async def put_file(file_id: str, request: Request) -> JSONResponse:
    owner = get_owner(request)
    if not valid_record_id(file_id):
        raise HTTPException(status_code=400, detail="invalid_file_id")
    payload = await json_body(request)
    encoded = payload.get("contentBase64")
    mime_type = payload.get("mimeType")
    encoded_limit = ((MAX_FILE_BYTES + 2) // 3) * 4 + 128 * 1024
    if not isinstance(encoded, str) or len(encoded) > encoded_limit:
        raise HTTPException(status_code=400, detail="invalid_file")
    try:
        content = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error) as error:
        raise HTTPException(status_code=400, detail="invalid_file") from error
    if not isinstance(mime_type, str) or not valid_file_content(mime_type, content):
        raise HTTPException(status_code=415, detail="unsupported_file")
    item_id = payload.get("itemId", "")
    if item_id and (not isinstance(item_id, str) or not valid_record_id(item_id)):
        raise HTTPException(status_code=400, detail="invalid_item_id")
    filename = safe_filename(payload.get("name"))
    updated_at = now_utc()
    blob_name = f"{owner}/{file_id}"
    metadata = {
        "id": file_id,
        "name": filename,
        "mime": mime_type,
        "size": len(content),
        "createdAt": payload.get("createdAt") or updated_at,
        "updatedAt": updated_at,
        "blobName": blob_name,
        "itemId": item_id,
    }
    try:
        blob_service().get_blob_client(
            container=BLOB_CONTAINER_NAME, blob=blob_name
        ).upload_blob(
            content,
            overwrite=True,
            content_settings=ContentSettings(
                content_type="application/octet-stream",
                content_disposition=f'attachment; filename="{filename}"',
            ),
        )
        table_client().upsert_entity(
            {
                "PartitionKey": owner,
                "RowKey": row_key("files", file_id),
                "Data": json.dumps(metadata, ensure_ascii=False, separators=(",", ":")),
                "UpdatedAt": updated_at,
            }
        )
        metadata.pop("blobName")
        return api_response(metadata, 201)
    except Exception as error:
        logging.exception("HomeAsset file write failed")
        raise HTTPException(status_code=503, detail="storage_unavailable") from error


@app.get("/api/v1/files/{file_id}")
def get_file(file_id: str, request: Request) -> Response:
    owner = get_owner(request)
    if not valid_record_id(file_id):
        raise HTTPException(status_code=400, detail="invalid_file_id")
    try:
        entity = table_client().get_entity(
            partition_key=owner, row_key=row_key("files", file_id)
        )
        metadata = json.loads(entity["Data"])
        blob_name = metadata.get("blobName")
        if not isinstance(blob_name, str) or not blob_name.startswith(f"{owner}/"):
            raise HTTPException(status_code=404, detail="not_found")
        content = (
            blob_service()
            .get_blob_client(container=BLOB_CONTAINER_NAME, blob=blob_name)
            .download_blob()
            .readall()
        )
        filename = safe_filename(metadata.get("name"))
        return Response(
            content,
            media_type="application/octet-stream",
            headers={
                "Cache-Control": "private, no-store",
                "Content-Disposition": f'attachment; filename="{filename}"',
                "X-Content-Type-Options": "nosniff",
            },
        )
    except ResourceNotFoundError as error:
        raise HTTPException(status_code=404, detail="not_found") from error
    except HTTPException:
        raise
    except Exception as error:
        logging.exception("HomeAsset file read failed")
        raise HTTPException(status_code=503, detail="storage_unavailable") from error


@app.delete("/api/v1/files/{file_id}")
def delete_file(file_id: str, request: Request) -> JSONResponse:
    owner = get_owner(request)
    if not valid_record_id(file_id):
        raise HTTPException(status_code=400, detail="invalid_file_id")
    try:
        table = table_client()
        entity = table.get_entity(
            partition_key=owner, row_key=row_key("files", file_id)
        )
        metadata = json.loads(entity["Data"])
        blob_name = metadata.get("blobName")
        if isinstance(blob_name, str) and blob_name.startswith(f"{owner}/"):
            try:
                blob_service().get_blob_client(
                    container=BLOB_CONTAINER_NAME, blob=blob_name
                ).delete_blob(delete_snapshots="include")
            except ResourceNotFoundError:
                pass
        table.delete_entity(partition_key=owner, row_key=row_key("files", file_id))
        return api_response({"deleted": True})
    except ResourceNotFoundError:
        return api_response({"deleted": True})
    except Exception as error:
        logging.exception("HomeAsset file delete failed")
        raise HTTPException(status_code=503, detail="storage_unavailable") from error


if os.path.isdir(WEB_ROOT):
    app.mount("/", StaticFiles(directory=WEB_ROOT, html=True), name="web")
