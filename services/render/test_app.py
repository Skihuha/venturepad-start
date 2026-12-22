"""The service's own guards: the secret, allowed hosts, and how the converters are run."""
import os
import subprocess
import sys
import time

import pytest

os.environ["RENDER_SERVICE_SECRET"] = "test-secret"
os.environ["SUPABASE_URL"] = "https://project.supabase.co"

import app as service  # noqa: E402
from fastapi import HTTPException  # noqa: E402


def test_secret_is_required():
    for bad in (None, "", "test-secre", "test-secret ", "é"):
        with pytest.raises(HTTPException) as e:
            service._auth(bad)
        assert e.value.status_code == 401
    service._auth("test-secret")


def test_only_our_storage_host():
    service._check_url("https://project.supabase.co/storage/v1/x")
    for bad in ("http://project.supabase.co/x", "https://evil.example/x", "https://project.supabase.co@evil.example/x",
                "file:///etc/passwd", "https://169.254.169.254/latest", "https://project.supabase.co.evil.example/"):
        with pytest.raises(HTTPException):
            service._check_url(bad)


def test_converters_get_no_secrets():
    out = service._run([sys.executable, "-c", "import os; print(dict(os.environ))"], 20)
    assert out.returncode == 0
    assert b"test-secret" not in out.stdout and b"supabase" not in out.stdout


def test_timeout_ends_the_whole_group():
    start = time.time()
    with pytest.raises(HTTPException):
        service._run(["sh", "-c", "sleep 97 & sleep 97"], 1)
    assert time.time() - start < 10
    assert subprocess.run(["pgrep", "-f", "^sleep 97$"], capture_output=True, check=False).stdout == b""


def test_memory_is_capped():
    out = service._run([sys.executable, "-c", "b = bytearray(5 * 1024 ** 3)"], 20)
    assert out.returncode != 0
