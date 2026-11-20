import os
import re

vulns = []
for root, dirs, files in os.walk("backend/app"):
    for f in files:
        if f.endswith(".py"):
            p = os.path.join(root, f)
            with open(p, "r", encoding="utf-8", errors="ignore") as fl:
                lines = fl.readlines()
                for idx, line in enumerate(lines):
                    if "execute(" in line or "text(" in line or "raw(" in line:
                        if ('f"' in line or "f'" in line or ".format(" in line or "%" in line):
                            # Skip harmless debug prints or server defaults
                            if "print(" in line or "logger." in line or "server_default=" in line:
                                continue
                            vulns.append((p, idx + 1, line.strip()))

print(f"Total potential occurrences: {len(vulns)}")
for p, lno, text in vulns:
    print(f"{p}:{lno} -> {text}")
