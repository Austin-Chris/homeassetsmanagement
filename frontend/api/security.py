import base64
import binascii
import hashlib
import json
import re
from typing import Any

ALLOWED_STORES = frozenset({"properties", "rooms", "items", "projects", "alerts"})
ALLOWED_FILE_TYPES = frozenset({"application/pdf", "image/jpeg", "image/png"})
MAX_RECORD_BYTES = 60 * 1024
MAX_FILE_BYTES = 8 * 1024 * 1024
_RECORD_ID = re.compile(r"^[A-Za-z0-9._-]{1,128}$")
_SAFE_FILENAME = re.compile(r"[^A-Za-z0-9._ -]")


def decode_principal_header(encoded: str | None) -> dict[str, Any] | None:
    if not encoded or len(encoded) > 16384:
        return None
    try:
        payload = base64.b64decode(encoded, validate=True)
        principal = json.loads(payload)
    except (binascii.Error, UnicodeDecodeError, json.JSONDecodeError):
        return None
    return principal if isinstance(principal, dict) else None


def owner_partition(
    principal: dict[str, Any] | None, allowed_owner_id: str | None
) -> str | None:
    if not principal:
        return None
    if not isinstance(allowed_owner_id, str) or not allowed_owner_id:
        return None
    claims = principal.get("claims")
    if not isinstance(claims, list):
        return None
    object_id = next(
        (
            claim.get("val")
            for claim in claims
            if isinstance(claim, dict)
            and claim.get("typ")
            in {"oid", "http://schemas.microsoft.com/identity/claims/objectidentifier"}
            and isinstance(claim.get("val"), str)
        ),
        None,
    )
    if object_id is None or object_id.casefold() != allowed_owner_id.casefold():
        return None
    return hashlib.sha256(object_id.casefold().encode("utf-8")).hexdigest()


def valid_record(store: str, record_id: str, record: Any) -> bool:
    if store not in ALLOWED_STORES or not _RECORD_ID.fullmatch(record_id):
        return False
    if not isinstance(record, dict) or record.get("id") != record_id:
        return False
    try:
        return (
            len(
                json.dumps(record, ensure_ascii=False, separators=(",", ":")).encode(
                    "utf-8"
                )
            )
            <= MAX_RECORD_BYTES
        )
    except (TypeError, ValueError):
        return False


def safe_filename(value: Any) -> str:
    if not isinstance(value, str):
        return "attachment"
    basename = value.replace("\\", "/").rsplit("/", 1)[-1]
    cleaned = _SAFE_FILENAME.sub("_", basename).strip(" .")[:120]
    return cleaned or "attachment"


def valid_file_content(mime_type: str, content: bytes) -> bool:
    if (
        not content
        or len(content) > MAX_FILE_BYTES
        or mime_type not in ALLOWED_FILE_TYPES
    ):
        return False
    signatures = {
        "application/pdf": content.startswith(b"%PDF-"),
        "image/jpeg": content.startswith(b"\xff\xd8\xff"),
        "image/png": content.startswith(b"\x89PNG\r\n\x1a\n"),
    }
    return signatures[mime_type]
