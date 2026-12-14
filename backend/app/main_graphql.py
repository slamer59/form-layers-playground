"""Standalone GraphQL backend: Strawberry's ASGI app + CORS, no FastAPI.

    cd backend && uv run uvicorn app.main_graphql:app --port 8001 --reload

POST http://localhost:8001/graphql (GET renders GraphiQL).
"""
from __future__ import annotations

from pathlib import Path

from starlette.middleware.cors import CORSMiddleware
from strawberry.asgi import GraphQL

from .adapter_graphql import build_schema
from .forms.store import DEFAULT_DIR, OverlayStore


def create_app(overlays_dir: Path = DEFAULT_DIR):
    graphql = GraphQL(build_schema(OverlayStore(overlays_dir)), graphql_ide="graphiql")
    return CORSMiddleware(graphql, allow_origins=["http://localhost:5173"],
                          allow_methods=["*"], allow_headers=["*"])


app = create_app()
