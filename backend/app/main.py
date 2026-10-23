from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .adapter_catalog import catalog_router
from .adapter_fastapi import build_router
from .forms.store import DEFAULT_DIR, OverlayStore


def create_app(overlays_dir: Path = DEFAULT_DIR) -> FastAPI:
    app = FastAPI(title="form-layers-playground")
    app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173"],
                       allow_methods=["*"], allow_headers=["*"])
    app.include_router(build_router(OverlayStore(overlays_dir)))
    app.include_router(catalog_router())
    return app


app = create_app()
