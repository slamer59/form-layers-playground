"""What can be chosen for every type: derived from layers.WIDGETS, so the registry stays the single source.

Framework-free. `type_catalog()` answers "which widgets and overlay properties does each Pydantic type
offer" and `field_capabilities(model)` answers the same per field of one model, with the code-level limits
an overlay may only tighten. Structural types (nested model, union, list[Model], dict, Enum class) are
listed too, as `limited`: the type itself is not editable, but nested models and unions
expose their inner fields through `nested_field_capabilities` (dotted overlay keys).
"""
from __future__ import annotations

from typing import Any

from pydantic import BaseModel

from .layers import WIDGETS, _deref, _flatten_optional, default_widget, object_schemas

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
    ("nested", "nested model", "$ref object", "the type itself is not editable; inner fields are addressable with dotted keys (see /fields)"),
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


def _capability(raw: dict, required: bool, defs: dict, by_type: dict) -> dict[str, Any]:
    flat = _flatten_optional(raw)
    tid = classify(raw, defs)
    entry = by_type[tid]
    hint = (raw.get("x-ui") or flat.get("x-ui") or {}).get("widget")
    limits = {k: flat[k] for k in ("minimum", "maximum") if k in flat}
    choices = flat.get("enum") or flat.get("items", {}).get("enum") or ([flat["const"]] if "const" in flat else None)
    return {
        "type": tid, "title": raw.get("title"), "required": required,
        "status": entry["status"], "widgets": entry["widgets"],
        "default_widget": hint or entry["default_widget"], "overlay": entry["overlay"],
        "limits": limits, "choices": choices, "note": entry["note"],
    }


def field_capabilities(model: type[BaseModel]) -> dict[str, dict[str, Any]]:
    """Per top-level field: its type, the widgets and overlay properties on offer, and the code limits."""
    schema = model.model_json_schema()
    defs, required = schema.get("$defs", {}), set(schema.get("required", []))
    by_type = {e["id"]: e for e in type_catalog()}
    return {name: _capability(raw, name in required, defs, by_type)
            for name, raw in schema.get("properties", {}).items()}


def _tag_of(branch: dict, discriminator: str | None) -> str | None:
    prop = branch.get("properties", {}).get(discriminator or "", {})
    return str(prop["const"]) if "const" in prop else None


def nested_field_capabilities(model: type[BaseModel]) -> dict[str, dict[str, Any]]:
    """The fields INSIDE nested models and discriminated unions, same entries as field_capabilities.

    Key = the path with the union tag of each branch: `address.FR.postal_code` (plain nested models
    have none: `address.zip`). Each entry adds `path` (the overlay key, no tag: `address.postal_code`,
    shared by every branch declaring it) and, under a union, `branch` (the tag) and `parent`
    (the dotted path of the container). Recursive models stop at the first repeat."""
    schema = model.model_json_schema()
    defs = schema.get("$defs", {})
    by_type = {e["id"]: e for e in type_catalog()}
    out: dict[str, dict[str, Any]] = {}

    def walk(props: dict, key: tuple[str, ...], path: tuple[str, ...], seen: tuple[str, ...], branch: str | None):
        for name, raw in props.items():
            if name == "$":
                continue
            child_key, child_path = (*key, name), (*path, name)
            for obj, tag in _children(raw, defs):
                if obj.get("title") in seen and "$ref" in raw:
                    continue
                inner = {**{n: p for n, p in obj.get("properties", {}).items()}}
                req = set(obj.get("required", []))
                base_key = (*child_key, tag) if tag else child_key
                for n, p in inner.items():
                    ek, ep = (*base_key, n), (*child_path, n)
                    cap = _capability(p, n in req, defs, by_type)
                    cap["path"] = ".".join(ep)
                    cap["parent"] = ".".join(child_path)
                    if tag:
                        cap["branch"] = tag
                    out[".".join(ek)] = cap
                walk(inner, base_key, child_path, (*seen, obj.get("title", "")), tag)

    walk(schema.get("properties", {}), (), (), (), None)
    return out


def _children(raw: dict, defs: dict) -> list[tuple[dict, str | None]]:
    """(object schema, union tag) for each object a property can hold."""
    node = _deref(_flatten_optional(_deref(raw, defs)), defs)
    disc = (node.get("discriminator") or {}).get("propertyName")
    for key in ("oneOf", "anyOf"):
        if key in node:
            out = []
            for m in node[key]:
                if m.get("type") == "null":
                    continue
                for o in object_schemas(m, defs):
                    out.append((o, _tag_of(o, disc) or o.get("title")))
            return out
    return [(o, None) for o in object_schemas(node, defs)]
