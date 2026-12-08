from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import models  # noqa: F401  (registers tables)
from .config import CORS_ORIGINS, SEED_DEMO_DATA, STATIC_DIR
from .database import Base, engine
from .routers import api, detection
from .services.seed import seed


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)
    if SEED_DEMO_DATA:
        seed()
    yield


app = FastAPI(title="DrowRizz API", version="1.0.0", lifespan=lifespan,
              description="Drowsiness detection and driver safety. Emergency actions are simulated.")
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])
app.include_router(api.router)
app.include_router(detection.router)

# Serve the built React app if it exists (npm run build in /frontend)
if STATIC_DIR.is_dir():
    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        f = STATIC_DIR / path
        return FileResponse(f if path and f.is_file() else STATIC_DIR / "index.html")
