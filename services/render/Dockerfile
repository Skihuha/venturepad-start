# VenturePrep render service: PowerPoint/Word → PDF (LibreOffice), PDF → page images
# (Poppler), scanned pages → text (Tesseract), Deck Rewrite's visual check.
# Carlito and Caladea have the same widths as Calibri and Cambria, so decks lay out as in
# PowerPoint. Stateless; holds a job's PDF for 15 minutes.
#
# Base image pinned by digest so the same commit builds on the same base; Dependabot
# (docker, /services/render) proposes newer ones.
FROM python:3.12-slim@sha256:d348349087e79cfc52b4a3eda389c62ff9cee8f71f01cafb9e0f4e3e7eb70c14

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PORT=10000

# tini reaps the processes LibreOffice leaves behind and passes SIGTERM on.
RUN apt-get update && apt-get install -y --no-install-recommends \
      tini \
      libreoffice-impress libreoffice-writer fonts-dejavu fonts-liberation fonts-noto-core \
      fonts-crosextra-carlito fonts-crosextra-caladea fonts-open-sans fonts-lato fonts-roboto \
      poppler-utils tesseract-ocr tesseract-ocr-eng tesseract-ocr-fra \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# The service opens files strangers upload, so it runs without root: a hole in LibreOffice
# or Poppler then can't change the image. The code stays owned by root (read-only to it).
RUN useradd --system --uid 10001 --create-home --home-dir /home/render --shell /usr/sbin/nologin render
COPY app.py deck_compare.py ./
USER 10001
ENV HOME=/home/render

EXPOSE 10000
# Render uses its own health check path (/health); this one is for Docker anywhere else.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["python", "-c", "import os,urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ[\"PORT\"]}/health', timeout=4)"]

ENTRYPOINT ["tini", "-g", "--"]
# One worker: LibreOffice conversions are serialised anyway, and memory stays predictable.
# exec: uvicorn gets SIGTERM itself and finishes the running request (up to 25 s) on a deploy.
CMD ["sh", "-c", "exec uvicorn app:app --host 0.0.0.0 --port ${PORT} --workers 1 --timeout-graceful-shutdown 25 --no-access-log"]
