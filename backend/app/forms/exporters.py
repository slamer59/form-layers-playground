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
    "switch": "checkbox",      # RJSF core has no switch
    "radio": "radio",
    "select": "select",
    "combobox": "select",
    "checkboxes": "checkboxes",
    "multiselect": "select",
    "date": "date",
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


def to_rjsf(resolved: ResolvedForm) -> dict:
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
        if widget:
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
