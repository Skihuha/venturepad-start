import os

# Tests exercise the routes, so the legacy gate (app/main.py) is open here.
os.environ.setdefault("LEGACY_API_ENABLED", "1")
