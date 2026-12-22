"""VenturePrep render service.

Called only by the `dataroom-intel` Edge Function (shared secret in `x-render-secret`).
It never holds database or storage keys: it reads the founder's original through a
short-lived signed download URL and writes page images to signed upload URLs.

  POST /prepare {source_url, filename}            -> {job_id, pages}
       PowerPoint/Word/ODP/ODT are converted to PDF with LibreOffice; PDFs are used as-is.
  POST /render  {job_id, uploads: {n: {lg, sm}}, ocr, keep} -> {pages: [{n, width, height, text, ocr}]}
       Called once per chunk of pages; keep=true leaves the PDF for the next chunk.
       Each page -> WebP 1600 px (lg) and 640 px (sm), uploaded; text from the PDF's text
       layer, or Tesseract when a page has none (scanned) and ocr=true.
  POST /ocr     {source_url, filename, pages: [n]}  -> {pages: [{n, text}]}
  POST /deck-compare {before_url, after_url, slides: [{n, page, boxes: [{id, x, y, w, h, changed}]}], uploads: {n: {before, after}}}
       -> {slides: [{n, outside, overflow: [box ids]}]}
       Called by the deck-rewrite Edge Function. Draws the founder's .pptx and the rewritten
       one, and reports changed boxes whose text spilled out (deck_compare.py). Before/after
       pictures of each compared slide go to the signed upload URLs (WebP, 1200 px).
  GET  /health
"""
from __future__ import annotations

import asyncio
import hmac
import io
import json
import logging
import os
import resource
import shutil
import signal
import subprocess
import tempfile
import time
import uuid
from pathlib import Path
from urllib.parse import urlparse

import httpx
from fastapi import FastAPI, Header, HTTPException, Request
from PIL import Image
from pydantic import BaseModel

from deck_compare import BoxRect, compare

SECRET = os.environ.get("RENDER_SERVICE_SECRET", "")
# Only fetch from / upload to this Supabase project (stops the service being used as a proxy).
ALLOWED_HOST = urlparse(os.environ.get("SUPABASE_URL", "")).hostname or ""
MAX_BYTES = 100 * 1024 * 1024
MAX_PAGES = 150
JOB_TTL_S = 15 * 60
LG_WIDTH, SM_WIDTH = 2400, 640
OFFICE_EXT = {"ppt", "pptx", "odp", "key", "doc", "docx", "odt", "rtf"}
WORK = Path(tempfile.gettempdir()) / "vp-render"
WORK.mkdir(exist_ok=True)
Image.MAX_IMAGE_PIXELS = 60_000_000  # a page is ~10 MP at most; Pillow refuses twice this

app = FastAPI(title="VenturePrep render service", docs_url=None, redoc_url=None, openapi_url=None)
logger = logging.getLogger("render")
logger.addHandler(logging.StreamHandler())
logger.setLevel(logging.INFO)
logger.propagate = False


@app.middleware("http")
async def _trace(request: Request, call_next):
    """One JSON log line per request, with the caller's x-request-id. No URLs, names or text."""
    given = request.headers.get("x-request-id", "")
    rid = given if 8 <= len(given) <= 64 and given.replace("-", "").replace("_", "").isalnum() else uuid.uuid4().hex
    t0, status = time.monotonic(), 500
    try:
        response = await call_next(request)
        status = response.status_code
        response.headers["x-request-id"] = rid
        return response
    finally:
        if request.url.path != "/health":
            logger.info(json.dumps({"level": "error" if status >= 500 else "info", "event": "request", "path": request.url.path,
                                    "status": status, "ms": round((time.monotonic() - t0) * 1000), "request_id": rid}))


_convert_lock = asyncio.Lock()  # LibreOffice can't run two conversions in one profile


def _auth(secret: str | None) -> None:
    if not SECRET or not secret or not hmac.compare_digest(secret.encode(), SECRET.encode()):
        raise HTTPException(401, "unauthorised")


def _check_url(url: str) -> str:
    u = urlparse(url)
    if u.scheme != "https" or not ALLOWED_HOST or u.hostname != ALLOWED_HOST:
        raise HTTPException(400, "url not allowed")
    return url


# Documents come from strangers, so the converters get no secrets, no proxy to the internet
# they'd use for linked pictures, and a ceiling on CPU, memory and file size.
TOOL_ENV = {
    "PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"), "HOME": str(WORK), "TMPDIR": str(WORK), "LANG": "C.UTF-8",
    "OMP_THREAD_LIMIT": "2", "http_proxy": "http://127.0.0.1:9", "https_proxy": "http://127.0.0.1:9",
}
MAX_TOOL_MEMORY = 4 * 1024 ** 3  # address space, not memory used: LibreOffice reserves a lot
MAX_TOOL_FILE = 512 * 1024 ** 2


def _limits(cpu_s: int):
    def set_limits() -> None:
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_s, cpu_s + 5))
        resource.setrlimit(resource.RLIMIT_AS, (MAX_TOOL_MEMORY, MAX_TOOL_MEMORY))
        resource.setrlimit(resource.RLIMIT_FSIZE, (MAX_TOOL_FILE, MAX_TOOL_FILE))
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    return set_limits


def _run(cmd: list[str], timeout: int) -> subprocess.CompletedProcess:
    """Runs a converter in its own process group. On a timeout the whole group is killed:
    `soffice` is a launcher, and killing only it leaves soffice.bin holding the memory."""
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL, env=TOOL_ENV,
                         start_new_session=True, preexec_fn=_limits(timeout))
    try:
        out, err = p.communicate(timeout=timeout)
        return subprocess.CompletedProcess(cmd, p.returncode, out, err)
    except subprocess.TimeoutExpired:
        os.killpg(p.pid, signal.SIGKILL)
        out, err = p.communicate()
        logger.warning(json.dumps({"level": "warn", "event": "converter_timeout", "tool": cmd[0], "seconds": timeout}))
        return subprocess.CompletedProcess(cmd, 124, out, err)


def _sweep() -> None:
    now = time.time()
    for d in WORK.iterdir():
        try:
            if now - d.stat().st_mtime > JOB_TTL_S:
                shutil.rmtree(d, ignore_errors=True)
        except FileNotFoundError:
            pass


async def _download(url: str, dest: Path) -> None:
    async with httpx.AsyncClient(timeout=60, follow_redirects=False) as c:
        async with c.stream("GET", _check_url(url)) as r:
            if r.status_code != 200:
                raise HTTPException(400, f"couldn't read the original ({r.status_code})")
            size = 0
            with dest.open("wb") as f:
                async for chunk in r.aiter_bytes():
                    size += len(chunk)
                    if size > MAX_BYTES:
                        raise HTTPException(413, "file too large")
                    f.write(chunk)


def _page_count(pdf: Path) -> int:
    out = _run(["pdfinfo", str(pdf)], 30)
    for line in out.stdout.decode(errors="ignore").splitlines():
        if line.startswith("Pages:"):
            return int(line.split()[1])
    raise HTTPException(422, "not a readable PDF")


async def _to_pdf(src: Path, job: Path) -> Path:
    ext = src.suffix.lower().lstrip(".")
    if ext == "pdf":
        return src
    if ext not in OFFICE_EXT:
        raise HTTPException(415, "unsupported file type")
    async with _convert_lock:
        profile = job / "lo-profile"
        res = await asyncio.to_thread(_run, [
            "soffice", f"-env:UserInstallation=file://{profile}", "--headless", "--norestore",
            "--convert-to", "pdf", "--outdir", str(job), str(src)], 180)
    pdf = job / (src.stem + ".pdf")
    if res.returncode != 0 or not pdf.exists():
        raise HTTPException(422, "conversion failed")
    return pdf


def _page_text(pdf: Path, n: int) -> str:
    out = _run(["pdftotext", "-f", str(n), "-l", str(n), "-layout", str(pdf), "-"], 30)
    return " ".join(out.stdout.decode(errors="ignore").split())


def _rasterise(pdf: Path, n: int, width: int, dest_stem: Path) -> Path:
    _run(["pdftoppm", "-f", str(n), "-l", str(n), "-scale-to-x", str(width), "-scale-to-y", "-1",
          "-png", "-singlefile", str(pdf), str(dest_stem)], 60)
    png = dest_stem.with_suffix(".png")
    if not png.exists():
        raise HTTPException(422, f"page {n} couldn't be drawn")
    return png


def _ocr(png: Path) -> str:
    out = _run(["tesseract", str(png), "-", "-l", "eng+fra", "--psm", "3"], 90)
    return " ".join(out.stdout.decode(errors="ignore").split())


def _webp(png: Path, width: int, quality: int) -> tuple[bytes, int, int]:
    with Image.open(png) as im:
        im = im.convert("RGB")
        if im.width != width:
            im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, "WEBP", quality=quality, method=4)
        return buf.getvalue(), im.width, im.height


async def _put(client: httpx.AsyncClient, url: str, data: bytes) -> None:
    r = await client.put(_check_url(url), content=data, headers={"content-type": "image/webp", "x-upsert": "true"})
    if r.status_code >= 300:
        raise HTTPException(502, f"upload failed ({r.status_code})")


class PrepareBody(BaseModel):
    source_url: str
    filename: str


class RenderBody(BaseModel):
    job_id: str
    uploads: dict[str, dict[str, str]]
    ocr: bool = True
    keep: bool = False  # more chunks to come: keep the converted PDF for the next call


class OcrBody(BaseModel):
    source_url: str
    filename: str
    pages: list[int]


@app.get("/health")
def health() -> dict:
    return {"ok": True}


@app.post("/prepare")
async def prepare(body: PrepareBody, x_render_secret: str | None = Header(None)) -> dict:
    _auth(x_render_secret)
    _sweep()
    job_id = uuid.uuid4().hex
    job = WORK / job_id
    job.mkdir()
    ext = (Path(body.filename).suffix.lower() or ".pdf")[:6]
    src = job / f"source{ext}"
    try:
        await _download(body.source_url, src)
        pdf = await _to_pdf(src, job)
        if pdf != job / "doc.pdf":
            pdf.rename(job / "doc.pdf")
        return {"job_id": job_id, "pages": _page_count(job / "doc.pdf")}
    except Exception:
        shutil.rmtree(job, ignore_errors=True)
        raise


@app.post("/render")
async def render(body: RenderBody, x_render_secret: str | None = Header(None)) -> dict:
    _auth(x_render_secret)
    if not body.job_id.isalnum():
        raise HTTPException(400, "bad job")
    job = WORK / body.job_id
    pdf = job / "doc.pdf"
    if not pdf.exists():
        raise HTTPException(404, "job expired, prepare again")
    pages = sorted(int(n) for n in body.uploads)[:MAX_PAGES]
    out = []
    async with httpx.AsyncClient(timeout=60) as client:
        for n in pages:
            png = await asyncio.to_thread(_rasterise, pdf, n, LG_WIDTH, job / f"p{n}")
            lg, w, h = await asyncio.to_thread(_webp, png, LG_WIDTH, 92)
            sm, _, _ = await asyncio.to_thread(_webp, png, SM_WIDTH, 75)
            await asyncio.gather(_put(client, body.uploads[str(n)]["lg"], lg), _put(client, body.uploads[str(n)]["sm"], sm))
            text = await asyncio.to_thread(_page_text, pdf, n)
            used_ocr = False
            if body.ocr and len(text) < 20:
                text, used_ocr = await asyncio.to_thread(_ocr, png), True
            png.unlink(missing_ok=True)
            out.append({"n": n, "width": w, "height": h, "text": text[:20000], "ocr": used_ocr})
    if not body.keep:
        shutil.rmtree(job, ignore_errors=True)
    else:
        os.utime(job)  # keep it fresh for the TTL sweep
    return {"pages": out}


@app.post("/ocr")
async def ocr(body: OcrBody, x_render_secret: str | None = Header(None)) -> dict:
    _auth(x_render_secret)
    _sweep()
    job = WORK / uuid.uuid4().hex
    job.mkdir()
    try:
        ext = (Path(body.filename).suffix.lower() or ".pdf")[:6]
        src = job / f"source{ext}"
        await _download(body.source_url, src)
        pdf = await _to_pdf(src, job)
        total = _page_count(pdf)
        out = []
        for n in sorted(set(p for p in body.pages if 1 <= p <= min(total, MAX_PAGES))):
            png = await asyncio.to_thread(_rasterise, pdf, n, 2000, job / f"o{n}")
            out.append({"n": n, "text": (await asyncio.to_thread(_ocr, png))[:20000]})
            png.unlink(missing_ok=True)
        return {"pages": out}
    finally:
        shutil.rmtree(job, ignore_errors=True)


class CompareBox(BaseModel):
    id: str
    x: float
    y: float
    w: float
    h: float
    changed: bool = False


class CompareSlide(BaseModel):
    n: int
    page: int
    boxes: list[CompareBox]


class CompareBody(BaseModel):
    before_url: str
    after_url: str
    slides: list[CompareSlide]
    uploads: dict[str, dict[str, str]] = {}


COMPARE_WIDTH = 1200


@app.post("/deck-compare")
async def deck_compare(body: CompareBody, x_render_secret: str | None = Header(None)) -> dict:
    _auth(x_render_secret)
    _sweep()
    job = WORK / uuid.uuid4().hex
    job.mkdir()
    try:
        (job / "a").mkdir()
        (job / "b").mkdir()
        before, after = job / "a" / "deck.pptx", job / "b" / "deck.pptx"
        await asyncio.gather(_download(body.before_url, before), _download(body.after_url, after))
        pdf_a = await _to_pdf(before, job / "a")
        pdf_b = await _to_pdf(after, job / "b")
        pages_a, pages_b = _page_count(pdf_a), _page_count(pdf_b)
        out = []
        async with httpx.AsyncClient(timeout=60) as client:
            for s in body.slides[:MAX_PAGES]:
                if not (1 <= s.page <= min(pages_a, pages_b)):
                    continue
                png_a = await asyncio.to_thread(_rasterise, pdf_a, s.page, COMPARE_WIDTH, job / f"a{s.n}")
                png_b = await asyncio.to_thread(_rasterise, pdf_b, s.page, COMPARE_WIDTH, job / f"b{s.n}")
                with Image.open(png_a) as ia, Image.open(png_b) as ib:
                    res = compare(ia, ib, [BoxRect(b.id, b.x, b.y, b.w, b.h, b.changed) for b in s.boxes])
                up = body.uploads.get(str(s.n))
                if up:
                    wa, _, _ = await asyncio.to_thread(_webp, png_a, COMPARE_WIDTH, 82)
                    wb, _, _ = await asyncio.to_thread(_webp, png_b, COMPARE_WIDTH, 82)
                    await asyncio.gather(_put(client, up["before"], wa), _put(client, up["after"], wb))
                out.append({"n": s.n, **res})
        return {"slides": out}
    finally:
        shutil.rmtree(job, ignore_errors=True)
