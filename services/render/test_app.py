"""python3 -m pytest services/render/test_app.py — the service itself: who may call it, its
timeouts, and (where LibreOffice and Poppler are installed) a real .pptx drawn to a page."""
import asyncio
import os
import shutil
import sys
import time
from pathlib import Path

os.environ.setdefault("RENDER_SERVICE_SECRET", "test-secret")
os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")

import pytest
from fastapi.testclient import TestClient

import app as svc

client = TestClient(svc.app)
DECK = Path(__file__).resolve().parents[2] / "supabase/tests/deck-fixtures/textboxes.pptx"


def test_health_is_open_and_everything_else_needs_the_secret():
    assert client.get("/health").json() == {"ok": True}
    body = {"source_url": "https://example.supabase.co/x", "filename": "a.pdf"}
    assert client.post("/prepare", json=body).status_code == 401
    assert client.post("/prepare", json=body, headers={"x-render-secret": "wrong"}).status_code == 401


def test_only_our_storage_is_fetched():
    r = client.post("/prepare", json={"source_url": "https://evil.test/x", "filename": "a.pdf"}, headers={"x-render-secret": "test-secret"})
    assert r.status_code == 400


def test_the_callers_request_id_comes_back():
    assert client.get("/health", headers={"x-request-id": "abc-12345"}).headers["x-request-id"] == "abc-12345"
    assert client.get("/health", headers={"x-request-id": 'x"} bad'}).headers["x-request-id"] != 'x"} bad'


def test_a_hung_converter_is_killed_with_its_children():
    t0 = time.monotonic()
    r = svc._run(["sh", "-c", "sleep 43210 & echo $!; wait"], 1)
    assert r.returncode == 124 and time.monotonic() - t0 < 5
    child = int(r.stdout.split()[0])
    time.sleep(0.2)
    stat = Path(f"/proc/{child}/stat")
    assert not stat.exists() or stat.read_text().split(") ")[1].startswith("Z")


def test_converters_get_no_secrets():
    out = svc._run([sys.executable, "-c", "import os; print(dict(os.environ))"], 20)
    assert out.returncode == 0
    assert svc.SECRET.encode() not in out.stdout and b"supabase" not in out.stdout


def test_memory_is_capped():
    assert svc._run([sys.executable, "-c", "b = bytearray(5 * 1024 ** 3)"], 20).returncode != 0


@pytest.mark.skipif(not (shutil.which("soffice") and shutil.which("pdftoppm") and DECK.exists()), reason="needs LibreOffice, Poppler and the repo")
def test_a_real_deck_becomes_a_page_image(tmp_path):
    src = tmp_path / "source.pptx"
    shutil.copy(DECK, src)
    pdf = asyncio.run(svc._to_pdf(src, tmp_path))
    assert svc._page_count(pdf) >= 1
    data, w, _ = svc._webp(svc._rasterise(pdf, 1, 800, tmp_path / "p1"), 800, 80)
    assert w == 800 and data[8:12] == b"WEBP"
