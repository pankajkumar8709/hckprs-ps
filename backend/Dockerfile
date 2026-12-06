# LifeOS backend — FastAPI + Groq + local embeddings.
# Includes Tesseract + Poppler so scanned-PDF OCR works (Render's default image lacks them).
FROM python:3.12-slim

# System deps: Tesseract (OCR), Poppler (pdf2image), build tools for some wheels.
RUN apt-get update && apt-get install -y --no-install-recommends \
        tesseract-ocr \
        poppler-utils \
        build-essential \
        libpq-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Python deps first (layer caching).
COPY requirements.txt .
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r requirements.txt

# App code.
COPY . .

# Run as a non-root user.
RUN useradd -m appuser && chown -R appuser:appuser /app
USER appuser

# HuggingFace model cache lives here; sentence-transformers downloads MiniLM on first use.
ENV HF_HOME=/app/.hf_cache
ENV PYTHONUNBUFFERED=1

# $PORT is injected by the platform (Render/Fly); default 8000 for local docker run.
ENV PORT=8000
EXPOSE 8000

# Apply DB migrations, then start the API. (Alembic is idempotent — safe on every boot.)
CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
