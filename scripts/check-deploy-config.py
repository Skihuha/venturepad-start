#!/usr/bin/env python3
"""Deployment files that must agree with each other. CI runs this; run it from anywhere.

  - vercel.json and frontend/vercel.json send the same headers, redirects and rewrites
    (which one Vercel reads depends on the project's Root Directory setting)
  - both Node version files and package.json name the same major version
  - no hosting config or browser code points at a retired onrender.com address: anyone can
    register a freed name there, and the app would send people's sign-in tokens to it
  - every Edge Function says in supabase/config.toml how its caller is checked
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
problems: list[str] = []

a = json.loads((ROOT / "vercel.json").read_text())
b = json.loads((ROOT / "frontend/vercel.json").read_text())
for key in ("headers", "redirects", "rewrites"):
    if a.get(key) != b.get(key):
        problems.append(f"vercel.json and frontend/vercel.json differ in '{key}': copy the change to both")

major = lambda v: re.search(r"\d+", v)[0]
nodes = {
    ".nvmrc": major((ROOT / ".nvmrc").read_text()),
    ".node-version": major((ROOT / ".node-version").read_text()),
    "package.json": major(json.loads((ROOT / "package.json").read_text())["engines"]["node"]),
    "frontend/package.json": major(json.loads((ROOT / "frontend/package.json").read_text())["engines"]["node"]),
}
if len(set(nodes.values())) > 1:
    problems.append(f"Node versions differ: {nodes}")

for f in [ROOT / "vercel.json", ROOT / "frontend/vercel.json", *sorted((ROOT / "frontend/src/lib").rglob("*.ts"))]:
    if re.search(r"https://[a-z0-9-]+\.onrender\.com", f.read_text()):
        problems.append(f"{f.relative_to(ROOT)} points the browser at an onrender.com address")

config = (ROOT / "supabase/config.toml").read_text()
for d in sorted((ROOT / "supabase/functions").iterdir()):
    if (d / "index.ts").exists() and f"[functions.{d.name}]" not in config:
        problems.append(f"supabase/config.toml has no [functions.{d.name}] entry")

for p in problems:
    print(f"::error::{p}")
if problems:
    sys.exit(1)
print("Deployment config is consistent.")
