"""
Supabase Storage — durable backing store for deck PDFs, slide thumbnails,
deck exports, and vault files.

Why this exists: uploads previously lived only on local disk (`uploads/`,
`exports/`), which is ephemeral on Render (and most PaaS hosts) — every
deploy or restart wipes it. This module makes Supabase Storage the source of
truth; local disk is kept as a fast in-process read cache (PyMuPDF/python-pptx
need real file paths to work with), self-healing by re-downloading from
storage whenever a local path is missing — see `ensure_local_copy()`.

Uses raw HTTPS calls (httpx, already a dependency) against Supabase's Storage
REST API with the service-role key, rather than adding the full supabase-py
SDK for what's a handful of endpoints.
"""
import os
import httpx
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential
from app.config import settings

BUCKET = "ventureprep-uploads"

# Retries connection-level failures only. Every function below already
# degrades gracefully on total failure (local disk keeps serving the
# request), so this exists purely to survive a transient network blip
# instead of quietly falling back to "storage never happened" on the first
# hiccup -- which is the exact gap that would let a redeploy silently wipe
# a file this module exists to protect.
_retry_transient = retry(
    retry=retry_if_exception_type((httpx.ConnectError, httpx.ConnectTimeout, httpx.ReadTimeout)),
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=0.5, min=0.5, max=4),
    reraise=True,
)
_STORAGE_BASE = f"{settings.SUPABASE_URL.rstrip('/')}/storage/v1"
_bucket_ready = False


def _headers(content_type: str | None = None) -> dict:
    h = {
        "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}",
        "apikey": settings.SUPABASE_SERVICE_ROLE_KEY,
    }
    if content_type:
        h["Content-Type"] = content_type
    return h


async def _ensure_bucket() -> None:
    """Create the bucket if it doesn't exist yet. Idempotent — a 400
    "already exists" response is the expected steady state, not an error.

    PRIVATE: it holds founders' pitch decks. Every reader here uses the
    service-role key, so nothing needs public URLs (it used to be created
    public; migration 20261205090000_dataroom_hardening closed it)."""
    global _bucket_ready
    if _bucket_ready:
        return
    async with httpx.AsyncClient(timeout=15) as client:
        try:
            await client.post(
                f"{_STORAGE_BASE}/bucket",
                headers=_headers("application/json"),
                json={"id": BUCKET, "name": BUCKET, "public": False},
            )
        except Exception:
            pass  # network hiccup here just means upload_bytes will retry-fail loudly instead
    _bucket_ready = True


@_retry_transient
async def upload_bytes(path: str, data: bytes, content_type: str = "application/octet-stream") -> bool:
    """Upload (upsert) bytes to `path` inside the bucket. Returns True on success —
    callers should treat storage as best-effort and not block the user-facing
    request on it (local disk still serves the immediate response)."""
    await _ensure_bucket()
    async with httpx.AsyncClient(timeout=30) as client:
        try:
            resp = await client.post(
                f"{_STORAGE_BASE}/object/{BUCKET}/{path}",
                headers={**_headers(content_type), "x-upsert": "true"},
                content=data,
            )
            if resp.status_code not in (200, 201):
                print(f"[STORAGE] upload failed for {path}: {resp.status_code} {resp.text[:200]}", flush=True)
                return False
            return True
        except (httpx.ConnectError, httpx.ConnectTimeout, httpx.ReadTimeout):
            raise  # let _retry_transient handle it
        except Exception as e:
            print(f"[STORAGE] upload error for {path}: {e}", flush=True)
            return False


@_retry_transient
async def download_bytes(path: str) -> bytes | None:
    """Fetch raw bytes for `path`, or None if missing/unreachable."""
    async with httpx.AsyncClient(timeout=30) as client:
        try:
            resp = await client.get(f"{_STORAGE_BASE}/object/{BUCKET}/{path}", headers=_headers())
            if resp.status_code != 200:
                return None
            return resp.content
        except (httpx.ConnectError, httpx.ConnectTimeout, httpx.ReadTimeout):
            raise  # let _retry_transient handle it
        except Exception as e:
            print(f"[STORAGE] download error for {path}: {e}", flush=True)
            return None


@_retry_transient
async def delete_object(path: str) -> None:
    # The single-object DELETE (/object/{bucket}/{path}) route is unreliable on
    # this project — confirmed via direct testing to 404 spuriously. The
    # bulk-delete route (matching supabase-js's storage.remove()) works
    # consistently, so it's used even for one path.
    async with httpx.AsyncClient(timeout=15) as client:
        try:
            resp = await client.request(
                "DELETE", f"{_STORAGE_BASE}/object/{BUCKET}",
                headers=_headers("application/json"),
                json={"prefixes": [path]},
            )
            if resp.status_code != 200:
                print(f"[STORAGE] delete failed for {path}: {resp.status_code} {resp.text[:200]}", flush=True)
        except (httpx.ConnectError, httpx.ConnectTimeout, httpx.ReadTimeout):
            raise  # let _retry_transient handle it
        except Exception as e:
            print(f"[STORAGE] delete error for {path}: {e}", flush=True)




async def ensure_local_copy(local_path: str, storage_path: str) -> bool:
    """Self-heal: if `local_path` doesn't exist (e.g. after a redeploy wiped
    ephemeral disk), pull it back from Supabase Storage and write it to
    `local_path` so the existing file-path-based code (PyMuPDF, python-pptx,
    FileResponse) keeps working unchanged. Returns True if the file is
    present locally by the time this returns (whether it already was, or was
    just re-fetched)."""
    if os.path.exists(local_path):
        return True
    data = await download_bytes(storage_path)
    if data is None:
        return False
    os.makedirs(os.path.dirname(local_path) or ".", exist_ok=True)
    with open(local_path, "wb") as f:
        f.write(data)
    return True
