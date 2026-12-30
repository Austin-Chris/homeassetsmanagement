import base64
import json

from frontend.api.security import (
    decode_principal_header,
    owner_partition,
    safe_filename,
    valid_file_content,
    valid_record,
)


def principal_header(principal: dict[str, object]) -> str:
    return base64.b64encode(json.dumps(principal).encode()).decode()


def test_owner_partition_requires_matching_entra_object_id() -> None:
    allowed = {"claims": [{"typ": "oid", "val": "entra-user-1"}]}
    other_user = {"claims": [{"typ": "oid", "val": "entra-user-2"}]}

    assert owner_partition(allowed, "entra-user-1") is not None
    assert owner_partition(allowed, "entra-user-2") is None
    assert owner_partition(other_user, "entra-user-1") is None
    assert (
        owner_partition(
            {"userRoles": ["owner"], "userId": "entra-user-1"}, "entra-user-1"
        )
        is None
    )
    assert owner_partition(allowed, None) is None


def test_principal_header_rejects_malformed_and_oversized_values() -> None:
    assert decode_principal_header(None) is None
    assert decode_principal_header("not-base64!") is None
    assert decode_principal_header("A" * 16385) is None
    principal = {"claims": [{"typ": "oid", "val": "owner"}]}
    assert decode_principal_header(principal_header(principal)) == principal


def test_record_validation_blocks_store_and_id_tampering() -> None:
    record = {"id": "asset-1", "name": "Fridge"}

    assert valid_record("items", "asset-1", record)
    assert not valid_record("files", "asset-1", record)
    assert not valid_record("items", "../other-user", {"id": "../other-user"})
    assert not valid_record("items", "asset-1", {"id": "other-id"})
    assert not valid_record("items", "asset-1", {"id": "asset-1", "notes": "x" * 70000})


def test_file_name_and_content_validation() -> None:
    assert safe_filename("../../receipt.pdf") == "receipt.pdf"
    assert safe_filename("C:\\private\\bill.pdf") == "bill.pdf"
    assert valid_file_content("application/pdf", b"%PDF-1.7 demo")
    assert not valid_file_content("application/pdf", b"<script>alert(1)</script>")
    assert not valid_file_content("text/html", b"<script>alert(1)</script>")
