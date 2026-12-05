# VenturePrep render service: PowerPoint/Word → PDF (LibreOffice), PDF → page images
# (Poppler), scanned pages → text (Tesseract). Stateless; holds a job's PDF for 15 minutes.
FROM python:3.12-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      libreoffice-impress libreoffice-writer fonts-dejavu fonts-liberation fonts-noto-core \
      poppler-utils tesseract-ocr tesseract-ocr-eng tesseract-ocr-fra \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py .

ENV PORT=10000
# One worker: LibreOffice conversions are serialised anyway, and memory stays predictable.
CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT} --workers 1"]
