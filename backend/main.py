import os

from azure.monitor.opentelemetry import configure_azure_monitor

APPLICATIONINSIGHTS_CONNECTION_STRING = os.getenv(
    "APPLICATIONINSIGHTS_CONNECTION_STRING"
)

DEMO_API_KEY = os.getenv("DEMO_API_KEY")

if APPLICATIONINSIGHTS_CONNECTION_STRING:
    configure_azure_monitor(logger_name="agentic-rag")

import logging  # noqa: E402
from datetime import datetime, timezone  # noqa: E402

from fastapi import FastAPI  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import HTMLResponse  # noqa: E402
from pydantic import BaseModel  # noqa: E402

# ---------------------------------------------------------
# Logging configuration
# ---------------------------------------------------------

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)

logger = logging.getLogger("agentic-rag ")
logger.setLevel(logging.INFO)

# ---------------------------------------------------------
# FastAPI application
# ---------------------------------------------------------

app = FastAPI(
    title="Enterprise Agentic RAG API",
    description="Initial backend for the Azure Agentic RAG application",
    version="0.1.0",
)


# ---------------------------------------------------------
# CORS
# ---------------------------------------------------------

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Restrict this when deploying to production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------
# Request model
# ---------------------------------------------------------


class MessageRequest(BaseModel):
    message: str


# ---------------------------------------------------------
# Startup / shutdown
# ---------------------------------------------------------


@app.on_event("startup")
async def startup_event():
    logger.info("==========================================")
    logger.info("Enterprise Agentic RAG API started")
    logger.info("Application is ready")
    logger.info("==========================================")


@app.on_event("shutdown")
async def shutdown_event():
    logger.info("Enterprise Agentic RAG API shutting down")


# ---------------------------------------------------------
# Health endpoint
# ---------------------------------------------------------


@app.get("/health")
async def health():
    logger.info("Health check requested")

    return {
        "status": "healthy",
        "service": "agentic-rag-api",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/secret-check")
async def secret_check():
    return {
        "secret_loaded": bool(DEMO_API_KEY),
        "secret_length": len(DEMO_API_KEY) if DEMO_API_KEY else 0,
    }


# ---------------------------------------------------------
# Root endpoint
# ---------------------------------------------------------


@app.get("/")
async def root():
    logger.info("Root endpoint requested")

    return {
        "message": "Enterprise Agentic RAG API is running!",
        "version": "0.1.0",
    }


# ---------------------------------------------------------
# Simple message endpoint
# ---------------------------------------------------------


@app.post("/message")
async def message(request: MessageRequest):
    logger.info("Received message: %s", request.message)

    response = f"Backend received your message: {request.message}"

    logger.info("Sending response: %s", response)

    return {
        "message": response,
        "status": "success",
    }


# ---------------------------------------------------------
# Simple HTML test endpoint
# ---------------------------------------------------------


@app.get("/test", response_class=HTMLResponse)
async def test_page():
    logger.info("HTML test page requested")

    return """
    <!DOCTYPE html>
    <html>
        <head>
            <title>Agentic RAG Test</title>
        </head>

        <body>
            <h1>Enterprise Agentic RAG</h1>

            <p>Backend is running successfully.</p>

            <p>
                Try the following endpoints:
            </p>

            <ul>
                <li>GET /health</li>
                <li>GET /</li>
                <li>POST /message</li>
                <li>GET /docs</li>
            </ul>
        </body>
    </html>
    """
