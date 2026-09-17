from fastapi.testclient import TestClient

from agentic_rag.main import app

client = TestClient(app)


def test_root():
    response = client.get("/")

    assert response.status_code == 200

    data = response.json()

    assert data["message"] == "Enterprise Agentic RAG API is running!"
    assert data["version"] == "0.1.0"


def test_health():
    response = client.get("/health")

    assert response.status_code == 200

    data = response.json()

    assert data["status"] == "healthy"
    assert data["service"] == "agentic-rag-api"


def test_message():
    response = client.post(
        "/message",
        json={"message": "Hello Azure"},
    )

    assert response.status_code == 200

    data = response.json()

    assert data["status"] == "success"
    assert data["message"] == ("Backend received your message: Hello Azure")


def test_message_without_body():
    response = client.post("/message")

    assert response.status_code == 422
