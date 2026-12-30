FROM node:22-alpine AS web-build
WORKDIR /app/frontend
COPY frontend/ ./
RUN node build.mjs

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
	PYTHONUNBUFFERED=1 \
	PYTHONPATH=/app/api \
	WEB_ROOT=/app/web
WORKDIR /app
COPY frontend/api/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY frontend/api/ ./frontend/api/
COPY --from=web-build /app/frontend/dist/ ./web/
RUN sed -i 's/name="homeasset-cloud-api" content="false"/name="homeasset-cloud-api" content="true"/' ./web/index.html
RUN useradd --system --uid 10001 --create-home homeasset
USER 10001
EXPOSE 8000
CMD ["uvicorn", "frontend.api.app:app", "--app-dir", "/app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]