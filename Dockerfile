# ── stage 1: build frontend ───────────────
FROM node:20-alpine AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ── stage 2: runtime ──────────────────────
FROM python:3.11-slim
# PYTHONUTF8: slowapi auto-reads a `.env` in the CWD without specifying an
# encoding; forcing UTF-8 mode keeps that (and any other locale-default file
# read) from breaking on non-ASCII values regardless of container locale.
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PYTHONUTF8=1
WORKDIR /app

COPY backend/requirements.txt .
RUN pip install -r requirements.txt

COPY backend/ ./
COPY --from=web /web/dist ./app/static

EXPOSE 7860
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "7860", "--workers", "2"]
