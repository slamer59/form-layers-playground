"""Exporters: ResolvedForm -> other UI libraries' formats. Framework-free."""
from __future__ import annotations

import copy
from typing import Any

from .layers import ResolvedForm

# our widget name -> RJSF ui:widget (None = RJSF default for the type)
RJSF_WIDGETS: dict[str, str | None] = {
    "input": None,
    "textarea": "textarea",
    "password": "password",
    "slider": "range",
    "checkbox": "checkbox",
    "switch": "switch",        # custom shadcn Switch widget (frontend/src/renderers/rjsf/widgets.tsx)
    "radio": "radio",
    "select": "select",
    "combobox": "combobox",    # searchable Combobox (same custom registry)
    "checkboxes": "checkboxes",
    "multiselect": "multiselect",
    "date": "date",
    "input-otp": "inputOtp",
    "input-group": "inputGroup",
    "toggle": "toggle",
    "toggle-group": "toggleGroup",
    "native-select": "nativeSelect",
}


def _clean(node: Any) -> Any:
    """Drop OpenAPI-only keywords and null defaults that strict validators dislike."""
    if isinstance(node, dict):
        out = {}
        for k, v in node.items():
            if k == "discriminator":
                continue
            if k == "default" and v is None:
                continue
            out[k] = _clean(v)
        return out
    if isinstance(node, list):
        return [_clean(v) for v in node]
    return node


def _union_ui(prop: dict, defs: dict) -> dict:
    """uiSchema for the branches of a discriminated union: the tag field is hidden (the oneOf
    selector sets it) and per-field widget/placeholder hints come from the branches' `x-ui`.
    RJSF applies one uiSchema to whichever branch is selected, so same-named fields share it."""
    out: dict[str, Any] = {prop["discriminator"]["propertyName"]: {"ui:widget": "hidden"}}
    for member in prop["oneOf"]:
        branch = defs.get(member.get("$ref", "").rsplit("/", 1)[-1], member)
        for name, p in branch.get("properties", {}).items():
            hints = p.get("x-ui", {})
            entry: dict[str, Any] = {}
            if widget := RJSF_WIDGETS.get(hints.get("widget")):
                entry["ui:widget"] = widget
            if hints.get("placeholder"):
                entry["ui:placeholder"] = hints["placeholder"]
            if entry and name not in out:
                out[name] = entry
    return out


def _inline(node: Any, defs: dict, chain: tuple[str, ...] = ()) -> Any:
    """Deep copy with every $ref replaced by its definition (a ref already being expanded is kept)."""
    if isinstance(node, list):
        return [_inline(v, defs, chain) for v in node]
    if not isinstance(node, dict):
        return node
    if "$ref" in node:
        name = node["$ref"].rsplit("/", 1)[-1]
        if name in chain or name not in defs:
            return copy.deepcopy(node)
        node = {**defs[name], **{k: v for k, v in node.items() if k != "$ref"}}
        chain = (*chain, name)
    return {k: _inline(v, defs, chain) for k, v in node.items()}


def _objects(node: dict) -> list[dict]:
    """Object schemas (with properties) of an inlined property: union branches expanded, null dropped."""
    for key in ("oneOf", "anyOf"):
        if key in node:
            return [o for m in node[key] if m.get("type") != "null" for o in _objects(m)]
    if len(node.get("allOf", [])) == 1 and "properties" not in node:
        return _objects(node["allOf"][0])
    return [node] if "properties" in node else []


def _nested(props: dict, name: str, detail: list[dict], defs: dict, resolved: ResolvedForm,
            ui: dict[str, Any]) -> None:
    """Apply the nested Controls of top-level field `name`: titles/widgets into the uiSchema, hidden
    fields dropped, SHOW rules moved into if/then INSIDE each object (union branch) declaring the field.
    The union (or plain $ref) is inlined first so `address` and `billing_address` don't share branches."""
    props[name] = _inline(props[name], defs)
    for el in detail:
        path = tuple(p for p in el["scope"].split("/") if p not in ("#", "properties"))
        leaf, opts = path[-1], el.get("options", {})
        entry: dict[str, Any] = {}
        if widget := RJSF_WIDGETS.get(opts.get("widget")):
            entry["ui:widget"] = widget
        if el.get("label"):
            entry["ui:title"] = el["label"]
        if opts.get("help"):
            entry["ui:help"] = opts["help"]
        if opts.get("placeholder"):
            entry["ui:placeholder"] = opts["placeholder"]
        if entry:
            node = ui
            for seg in path[1:-1]:
                node = node.setdefault(seg, {})
            node.setdefault(leaf, {}).update(entry)

        holders = _objects(props[name])
        for seg in path[1:-1]:
            holders = [o for h in holders if seg in h["properties"] for o in _objects(h["properties"][seg])]
        holders = [h for h in holders if leaf in h["properties"]]
        rule = el.get("rule")
        for h in holders:
            if opts.get("hidden"):
                del h["properties"][leaf]
                h["required"] = [r for r in h.get("required", []) if r != leaf]
                continue
            if rule and rule.get("effect") == "SHOW" and rule["condition"]["scope"] == "#" + "".join(
                    f"/properties/{s}" for s in path[:-1]):
                then: dict[str, Any] = {"properties": {leaf: h["properties"].pop(leaf)}}
                key = ".".join(path)
                if any(key in r.require for r in resolved.rules):
                    then["required"] = [leaf]
                h["required"] = [r for r in h.get("required", []) if r != leaf]
                h.setdefault("allOf", []).append({"if": rule["condition"]["schema"], "then": then})
        for h in holders:
            if not h.get("required"):
                h.pop("required", None)


def to_rjsf(resolved: ResolvedForm, show_hidden: bool = False) -> dict:
    """RJSF schema + uiSchema. `show_hidden` (edit mode) routes discriminated unions through the
    custom `branches` field, which stacks one section per branch instead of the selector."""
    unions = {n: p for n, p in resolved.schema_["properties"].items()
              if "oneOf" in p and "discriminator" in p}
    defs = resolved.schema_.get("$defs", {})
    schema = _clean(copy.deepcopy(resolved.schema_))
    props: dict = schema.get("properties", {})
    required: list[str] = schema.get("required", [])
    ui: dict[str, Any] = {}
    order: list[str] = []
    conditionals: list[dict] = []

    rows: list[dict] = []
    visible: dict[str, dict] = {}
    for el in resolved.uischema["elements"]:
        if el["type"] == "HorizontalLayout":
            names = []
            for c in el["elements"]:
                names.append(c["scope"].rsplit("/", 1)[-1])
                visible[names[-1]] = c
            opts = el.get("options", {})
            rows.append({"columns": opts.get("columns", len(names)), "fields": names,
                         "spans": opts.get("spans", [1] * len(names))})
        else:
            visible[el["scope"].rsplit("/", 1)[-1]] = el

    # hidden fields (in the schema but absent from the uischema) are dropped
    for name in [n for n in props if n not in visible]:
        del props[name]
    schema["required"] = [n for n in required if n in props]
    if not schema["required"]:
        del schema["required"]

    for name, el in visible.items():
        order.append(name)
        opts = el.get("options", {})
        entry: dict[str, Any] = {}
        widget = RJSF_WIDGETS.get(opts.get("widget"))
        if widget and name not in unions:
            entry["ui:widget"] = widget
        if el.get("label"):
            entry["ui:title"] = el["label"]
        if opts.get("help"):
            entry["ui:help"] = opts["help"]
        if opts.get("placeholder"):
            entry["ui:placeholder"] = opts["placeholder"]
        prop = props[name]
        if prop.get("type") == "array" and "enum" in prop.get("items", {}):
            prop["uniqueItems"] = True
        if name in unions:
            entry.update(_union_ui(unions[name], defs))
            if show_hidden:
                entry["ui:field"] = "branches"
        if detail := opts.get("detail"):
            _nested(props, name, detail["elements"], defs, resolved, entry)
        if entry:
            ui[name] = entry

        rule = el.get("rule")
        if rule and rule.get("effect") == "SHOW":
            # shown only when the condition holds: move the definition into if/then
            conditionals.append({"if": rule["condition"]["schema"],
                                 "then": {"properties": {name: props.pop(name)}}})
            if name in schema.get("required", []):
                # required-ness comes from the rule's own `require`, not unconditionally
                schema["required"].remove(name)
                if not schema["required"]:
                    del schema["required"]

    ui["ui:order"] = order + ["*"]
    if rows:
        # consumed by the ObjectFieldTemplate in src/renderers/rjsf (grid, one column on phones)
        ui["ui:layout"] = rows
    if conditionals:
        schema["allOf"] = schema.get("allOf", []) + conditionals
    return {"schema": schema, "uiSchema": ui}
