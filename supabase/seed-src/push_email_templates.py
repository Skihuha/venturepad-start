#!/usr/bin/env python3
"""
Push the branded Supabase Auth email templates (supabase/templates/*.html +
subjects.json) to a project through the Management API.

Usage:  SUPABASE_ACCESS_TOKEN=sbp_... python3 -I supabase/seed-src/push_email_templates.py <project-ref>
Templates use Supabase's Go template variables: {{ .ConfirmationURL }}, {{ .Email }},
{{ .NewEmail }}, {{ .Token }}, {{ .SiteURL }}.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

TEMPLATES = Path(__file__).resolve().parents[1] / "templates"
NAMES = ["confirmation", "recovery", "magic_link", "invite", "email_change", "reauthentication"]


def main():
    ref = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("SUPABASE_PROJECT_REF")
    token = os.environ.get("SUPABASE_ACCESS_TOKEN")
    if not ref or not token:
        sys.exit("usage: SUPABASE_ACCESS_TOKEN=... push_email_templates.py <project-ref>")
    subjects = json.loads((TEMPLATES / "subjects.json").read_text())
    payload = {}
    for n in NAMES:
        payload[f"mailer_subjects_{n}"] = subjects[n]
        payload[f"mailer_templates_{n}_content"] = (TEMPLATES / f"{n}.html").read_text()
    r = subprocess.run(
        ["curl", "-s", "-m", "60", "-X", "PATCH", "-H", f"Authorization: Bearer {token}",
         "-H", "Content-Type: application/json", "--data-binary", "@-", "-w", "\n%{http_code}",
         f"https://api.supabase.com/v1/projects/{ref}/config/auth"],
        input=json.dumps(payload).encode(), capture_output=True, check=True)
    body, _, code = r.stdout.decode().rpartition("\n")
    if code != "200":
        sys.exit(f"HTTP {code}: {body[:400]}")
    cfg = json.loads(body)
    for n in NAMES:
        ok = cfg.get(f"mailer_templates_{n}_content") == payload[f"mailer_templates_{n}_content"]
        print(f"{n:18s} subject={cfg.get(f'mailer_subjects_{n}')!r:48s} template {'updated' if ok else 'MISMATCH'}")


if __name__ == "__main__":
    main()
