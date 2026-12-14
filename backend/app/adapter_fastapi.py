"""Thin FastAPI adapter. The ONLY module (with main.py) importing fastapi."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ValidationError

from .forms.exporters import to_rjsf
from .forms.layers import FormOverlay, validation_errors
from .forms.store import OverlayStore, UnknownForm


class ValidateBody(BaseModel):
    values: dict[str, Any]


def build_router(store: OverlayStore) -> APIRouter:
    r = APIRouter(prefix="/api")

    def resolved(form: str, client: str, show_hidden: bool = False):
        try:
            return store.resolve(form, client, show_hidden=show_hidden)
        except UnknownForm:
            raise HTTPException(404, f"unknown form {form!r}")

    @r.get("/forms")
    def list_forms():
        return {"forms": store.forms(), "clients": store.clients()}

    @r.get("/forms/{form}/{client}/spec")
    def spec(form: str, client: str, show_hidden: bool = False):
        """`show_hidden=true` keeps overlay-hidden fields in the uischema (the edit-mode form)."""
        rf = resolved(form, client, show_hidden)
        return {"schema": rf.schema_, "uischema": rf.uischema,
                "rjsf": to_rjsf(rf, show_hidden=show_hidden),
                "version": store.version(client, form)}

    @r.get("/forms/{form}/code-schema")
    def code_schema(form: str):
        """The Pydantic model's own schema, before any overlay (what overlays may only tighten)."""
        try:
            return store._model(form).model_json_schema()
        except UnknownForm:
            raise HTTPException(404, f"unknown form {form!r}")

    @r.post("/forms/{form}/{client}/validate")
    def validate(form: str, client: str, body: ValidateBody):
        rf = resolved(form, client)
        try:
            rf.model.model_validate(body.values)
        except ValidationError as e:
            return {"errors": validation_errors(e, body.values)}
        return {"errors": []}

    @r.get("/overlays/{client}/{form}")
    def get_overlay(client: str, form: str):
        try:
            return store.get_overlay(client, form).model_dump(exclude_none=True)
        except UnknownForm:
            raise HTTPException(404, f"unknown form {form!r}")

    @r.put("/overlays/{client}/{form}")
    def put_overlay(client: str, form: str, overlay: FormOverlay):
        try:
            errors = store.save_overlay(client, form, overlay)
        except UnknownForm:
            raise HTTPException(404, f"unknown form {form!r}")
        if errors:
            raise HTTPException(422, errors)
        return {"version": store.version(client, form)}

    return r
