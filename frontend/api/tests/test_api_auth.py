from fastapi.testclient import TestClient

from frontend.api.app import app

client = TestClient(app)


def test_health_is_available_without_household_data() -> None:
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "healthy", "service": "homeasset"}


def test_cloud_data_api_rejects_missing_easy_auth_principal() -> None:
    response = client.get("/api/v1/snapshot")

    assert response.status_code == 403
    assert response.json()["detail"] == "forbidden"
