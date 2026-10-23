"""What can be chosen for every type: derived from layers.WIDGETS, so the registry stays the single source.

Framework-free. `type_catalog()` answers "which widgets and overlay properties does each Pydantic type
offer" and `field_capabilities(model)` answers the same per field of one model, with the code-level limits
an overlay may only tighten. Structural types (nested model, union, list[Model], dict, Enum class) are
listed too, as `limited`: they pass through untouched and overlays only reach top-level fields.
"""
from __future__ import annotations

from typing import Any

from pydantic import BaseModel

from .layers import WIDGETS, _flatten_optional, default_widget

BASE = ["label", "help", "hidden", "required", "span"]


def _widgets_for(kind: str) -> list[str]:
    return [w for w, kinds in WIDGETS.items() if kind in kinds]


def _overlay_props(kind: str, widgets: list[str]) -> list[str]:
    props = list(BASE)
    if len(widgets) > 1:
        props.append("widget")
    if kind == "string":
        props.append("placeholder")
    if kind in ("integer", "number"):
        props += ["min", "max"]
    if kind in ("enum", "enum[]"):
        props.append("choices")
    return props


# type id -> (python type, JSON Schema shape, layers kind, sample property to ask default_widget about, note)
_FLAT: list[tuple[str, str, str, str, dict | None, str]] = [
    ("str", "str", "string", "string", {"type": "string"}, ""),
    ("int", "int", "integer", "integer", {"type": "integer"}, ""),
    ("float", "float", "number", "number", {"type": "number"}, ""),
    ("bool", "bool", "boolean", "boolean", {"type": "boolean"}, ""),
    ("literal_small", "Literal[...] (4 values or fewer)", "enum", "enum", {"enum": ["a", "b"]}, ""),
    ("literal_large", "Literal[...] (more than 4 values)", "enum", "enum", {"enum": list("abcde")}, ""),
    ("list_literal", "list[Literal[...]]", "enum[]", "array of enum", {"type": "array", "items": {"enum": ["a"]}}, "at least one when required"),
    ("date", "date", "date", "string/date", {"type": "string", "format": "date"}, "range limits are planned"),
]

_LIMITED: list[tuple[str, str, str, str]] = [
    ("nested", "nested model", "$ref object", "passes through; labels, widgets and choices of nested fields are not addressable yet"),
    ("list_model", "list[Model]", "array of object", "passes through; the UI offers add, remove and reorder rows only"),
    ("union", "discriminated union", "oneOf", "passes through; the UI offers a branch selector"),
    ("dict", "dict[str, X]", "additionalProperties", "passes through; the UI offers key/value rows"),
    ("enum_class", "Enum class", "$ref enum", "widget overlays are rejected today (typed as string); use Literal for now"),
    ("list_scalar", "list[str] / list[int]", "array of scalar", "passes through as a list editor"),
]


def type_catalog() -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for tid, py, kind, js, sample, note in _FLAT:
        widgets = _widgets_for(kind)
        out.append({
            "id": tid, "python": py, "json": js, "kind": kind,
            "default_widget": default_widget(sample), "widgets": widgets,
            "overlay": _overlay_props(kind, widgets), "status": "editable", "note": note,
        })
    out.append({
        "id": "optional", "python": "Optional[X]", "json": "anyOf null", "kind": None,
        "default_widget": None, "widgets": [], "overlay": ["required"], "status": "editable",
        "note": "same choices as X; required removes the empty option",
    })
    for tid, py, js, note in _LIMITED:
        out.append({
            "id": tid, "python": py, "json": js, "kind": None, "default_widget": None, "widgets": [],
            "overlay": ["label", "help", "hidden"], "status": "limited", "note": note,
        })
    return out


def classify(prop: dict, defs: dict) -> str:
    """Type id (see type_catalog) of one property of a model's JSON Schema."""
    p = _flatten_optional(prop)
    if "$ref" in p:
        target = defs.get(p["$ref"].rsplit("/", 1)[-1], {})
        return "enum_class" if "enum" in target else "nested"
    if "oneOf" in p or "anyOf" in p:
        return "union"
    if "enum" in p:
        return "literal_small" if len(p["enum"]) <= 4 else "literal_large"
    t = p.get("type")
    if t == "array":
        items = p.get("items", {})
        if "enum" in items:
            return "list_literal"
        if "$ref" in items or "oneOf" in items or "anyOf" in items or items.get("type") == "object":
            return "list_model"
        return "list_scalar"
    if t == "object":
        return "dict"
    if p.get("format") == "date":
        return "date"
    return {"integer": "int", "number": "float", "boolean": "bool", "string": "str"}.get(t or "string", "str")


def field_capabilities(model: type[BaseModel]) -> dict[str, dict[str, Any]]:
    """Per top-level field: its type, the widgets and overlay properties on offer, and the code limits."""
    schema = model.model_json_schema()
    defs, required = schema.get("$defs", {}), set(schema.get("required", []))
    by_type = {e["id"]: e for e in type_catalog()}
    out: dict[str, dict[str, Any]] = {}
    for name, raw in schema.get("properties", {}).items():
        flat = _flatten_optional(raw)
        tid = classify(raw, defs)
        entry = by_type[tid]
        hint = (raw.get("x-ui") or flat.get("x-ui") or {}).get("widget")
        limits = {k: flat[k] for k in ("minimum", "maximum") if k in flat}
        choices = flat.get("enum") or flat.get("items", {}).get("enum")
        out[name] = {
            "type": tid, "title": raw.get("title"), "required": name in required,
            "status": entry["status"], "widgets": entry["widgets"],
            "default_widget": hint or entry["default_widget"], "overlay": entry["overlay"],
            "limits": limits, "choices": choices, "note": entry["note"],
        }
    return out
