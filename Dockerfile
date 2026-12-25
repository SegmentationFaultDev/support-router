FROM node:24-slim AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.13.15 /uv /usr/local/bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
COPY src ./src
COPY --from=frontend /src/support_router/web/app ./src/support_router/web/app
RUN uv sync --locked --no-dev
COPY artifacts ./artifacts
RUN useradd --create-home app && chown -R app:app /app
USER app
EXPOSE 8000
CMD ["uv", "run", "--no-sync", "uvicorn", "support_router.api:app", "--host", "0.0.0.0", "--port", "8000"]
