# backend/api/index.py
import sys
from pathlib import Path

# Add the parent directory of 'backend' to Python path
# so that 'from app.main import app' works
sys.path.append(str(Path(__file__).parent.parent))

# Now import your FastAPI app
from app.main import app