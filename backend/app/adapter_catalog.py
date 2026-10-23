"""Thin FastAPI adapter for the type catalogue (the only other module importing fastapi)."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException

from .forms.catalog import field_capabilities, nested_field_capabilities, type_catalog
from .forms.forms import FORMS


def catalog_router() -> APIRouter:
    r = APIRouter(prefix="/api")

    @r.get("/types")
    def types():
        """Every type, its default widget, the alternatives and the overlay properties it accepts."""
        return {"types": type_catalog()}

    @r.get("/forms/{form}/fields")
    def fields(form: str):
        """The same answer per field of one form, with the code-level limits overlays may only tighten."""
        if form not in FORMS:
            raise HTTPException(404, f"unknown form {form!r}")
        model = FORMS[form]
        return {"fields": {**field_capabilities(model), **nested_field_capabilities(model)}}

    return r
