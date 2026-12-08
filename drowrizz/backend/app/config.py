"""Runtime configuration, read from environment variables."""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

DATABASE_URL = os.getenv("DROWRIZZ_DATABASE_URL", f"sqlite:///{BASE_DIR / 'drowrizz.db'}")
CORS_ORIGINS = [
    o.strip()
    for o in os.getenv(
        "DROWRIZZ_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if o.strip()
]
# Fill an empty database with one sample session so every screen has data.
SEED_DEMO_DATA = os.getenv("DROWRIZZ_SEED_DEMO_DATA", "true").lower() == "true"
# If the React app has been built, FastAPI can serve it from one process.
STATIC_DIR = Path(os.getenv("DROWRIZZ_STATIC_DIR", BASE_DIR.parent / "frontend" / "dist"))
MAX_FRAME_BYTES = 1_500_000
