#!/usr/bin/env python3
"""Checks the live site's headers: python3 scripts/check-live-headers.py https://ventureprepservices.com

Pages must never be stored by a shared cache, hashed files must be, and the security
headers from vercel.json must really be sent. Reads public pages only."""
import re
import sys
import urllib.request

site = sys.argv[1].rstrip("/")
bad: list[str] = []


def get(path: str):
    req = urllib.request.Request(site + path, headers={"User-Agent": "deploy-check", "Accept-Encoding": "br, gzip"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.headers, r.read()


def want(ok: bool, what: str) -> None:
    print(("ok    " if ok else "FAIL  ") + what)
    if not ok:
        bad.append(what)


for path in ("/", "/dashboard"):
    h, _ = get(path)
    cc = h.get("cache-control", "")
    want("max-age=0" in cc or "no-store" in cc, f"{path} is revalidated on every visit ({cc})")
    want("content-security-policy" in h and "onrender.com" not in h["content-security-policy"], f"{path} sends the content security policy")
    want("max-age=" in h.get("strict-transport-security", ""), f"{path} forces HTTPS")
    want(h.get("x-content-type-options") == "nosniff", f"{path} sends nosniff")

plain = urllib.request.urlopen(urllib.request.Request(site + "/", headers={"User-Agent": "deploy-check"}), timeout=30).read().decode()
m = re.search(r'/assets/[^"]+\.js', plain)
want(bool(m), "the page names its script file")
if m:
    h, _ = get(m[0])
    want("immutable" in h.get("cache-control", ""), "hashed files are cached for good")
    want(h.get("content-encoding") in ("br", "gzip"), f"scripts are compressed ({h.get('content-encoding')})")

sys.exit(1 if bad else 0)
