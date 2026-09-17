FROM python:3.12-slim

# Prevent Python from creating .pyc files
# and make logs appear immediately
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV PYTHONPATH=/app/src

# Application directory
WORKDIR /app

# Install Python dependencies first
# This allows Docker to cache this layer
COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

# Copy backend application
COPY src/ ./src/

# Container listens on 8000
EXPOSE 8000

# Start FastAPI
CMD ["uvicorn", "agentic_rag.main:app", "--host", "0.0.0.0", "--port", "8000"]