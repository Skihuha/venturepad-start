"""The legacy API is closed unless LEGACY_API_ENABLED=1 (review 2026-12, B1)."""
import importlib
import sys

from fastapi.testclient import TestClient


def _fresh_app(monkeypatch, enabled: bool):
    if enabled:
        monkeypatch.setenv("LEGACY_API_ENABLED", "1")
    else:
        monkeypatch.delenv("LEGACY_API_ENABLED", raising=False)
    sys.modules.pop("app.main", None)
    return importlib.import_module("app.main").app


def test_closed_by_default(monkeypatch):
    client = TestClient(_fresh_app(monkeypatch, False))
    assert client.post("/api/v1/agent0/generate-pushback", json={}).status_code == 410
    assert client.post("/api/v1/auth/otp/send", json={}).status_code == 410
    assert client.get("/openapi.json").status_code in (404, 410)
    assert client.get("/docs").status_code in (404, 410)


def test_open_when_enabled(monkeypatch):
    client = TestClient(_fresh_app(monkeypatch, True))
    assert client.get("/openapi.json").status_code == 200
    sys.modules.pop("app.main", None)
