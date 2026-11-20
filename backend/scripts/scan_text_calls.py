import os
import re

text_calls = []
for root, dirs, files in os.walk("backend/app"):
    for f in files:
        if f.endswith(".py"):
            p = os.path.join(root, f)
            with open(p, "r", encoding="utf-8", errors="ignore") as fl:
                content = fl.read()
                # Find all text(...) patterns
                matches = re.finditer(r'text\s*\(\s*([^\)]+)\)', content)
                for m in matches:
                    arg = m.group(1).strip()
                    # Check if it has variable or format
                    if not (arg.startswith('"') or arg.startswith("'") or arg.startswith('"""')):
                        text_calls.append((p, arg))
                    elif 'f"' in arg or "f'" in arg or ".format" in arg or "%" in arg:
                        text_calls.append((p, arg))

print(f"Total dynamic text() occurrences: {len(text_calls)}")
for p, arg in text_calls:
    print(f"{p} -> {arg}")
