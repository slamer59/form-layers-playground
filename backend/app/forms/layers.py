"""Layered form definitions: code defaults + config overlays (YAML now, admin UI later).

    Layer 0  Pydantic model         types, constraints, Annotated UI hints   (developers, in code)
    Layer 1  widget registry        default widget per JSON type             (developers, in code)
    Layer 2+ FormOverlay(s)         labels, widgets, order, hidden, required,
                                    narrower choices/ranges, show/require rules
                                    (product defaults, per client, admin UI)

Every overlay layer uses the SAME Pydantic model (FormOverlay), so YAML, DB rows
and an admin editor all share one format, validated the same way.

`resolve()` merges the layers ONCE and derives BOTH outputs from the result:
    - a Pydantic model for server validation
    - a JSON Forms {schema, uischema} for the UI
so the form and the server can never disagree.
"""
from __future__ import annotations

import json
from functools import lru_cache
from typing import Annotated, Any, Literal, Union, get_args, get_origin
import types as _types

from pydantic import (BaseModel, ConfigDict, Field, ValidationError, create_model,
                      model_validator)
from pydantic_core import PydanticCustomError, PydanticUndefined

# --------------------------------------------------------------------------- #
# Layer 1: widget registry (Strategy). widget -> JSON "kinds" it can render.
# --------------------------------------------------------------------------- #
WIDGETS: dict[str, set[str]] = {
    "input": {"string", "integer", "number"},
    "textarea": {"string"},
    "password": {"string"},
    "slider": {"integer", "number"},
    "checkbox": {"boolean"},
    "switch": {"boolean"},
    "radio": {"enum"},
    "select": {"enum"},
    "combobox": {"enum"},
    "checkboxes": {"enum[]"},
    "multiselect": {"enum[]"},
    "date": {"date"},
}


def _flatten_optional(prop: dict) -> dict:
    if "anyOf" in prop:
        non_null = [a for a in prop["anyOf"] if a.get("type") != "null"]
        if len(non_null) == 1:
            prop = {**{k: v for k, v in prop.items() if k != "anyOf"}, **non_null[0]}
    return prop


def kind_of(prop: dict) -> str:
    prop = _flatten_optional(prop)
    if "enum" in prop:
        return "enum"
    if prop.get("type") == "array" and "enum" in prop.get("items", {}):
        return "enum[]"
    if prop.get("format") == "date":
        return "date"
    return prop.get("type", "string")


def default_widget(prop: dict) -> str:
    kind = kind_of(prop)
    if kind == "enum":
        return "radio" if len(_flatten_optional(prop)["enum"]) <= 4 else "select"
    return {"boolean": "checkbox", "enum[]": "checkboxes", "date": "date"}.get(kind, "input")


# --------------------------------------------------------------------------- #
# Overlay format (Layer 2+): what non-developers are allowed to change.
# --------------------------------------------------------------------------- #
class FieldOverlay(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # presentation: free to change
    label: str | None = None
    help: str | None = None
    placeholder: str | None = None
    widget: str | None = None
    hidden: bool | None = None          # hidden fields keep their default value
    span: int | None = Field(None, ge=1)  # width in cells of its layout row (<= row columns)

    # validation: may only TIGHTEN what the code allows
    required: bool | None = None
    choices: list[Any] | None = None    # subset of the enum
    min: float | None = None
    max: float | None = None


class Condition(BaseModel):
    model_config = ConfigDict(extra="forbid")
    field: str
    op: Literal["eq", "in", "filled"] = "eq"
    value: Any = None

    def ok(self, data: dict) -> bool:
        v = data.get(self.field)
        if self.op == "eq":
            return v == self.value
        if self.op == "in":
            return v in self.value
        return v not in (None, "", [], {})

    def schema(self) -> dict:
        match self.op:
            case "eq":
                c = {"const": self.value}
            case "in":
                c = {"enum": list(self.value)}
            case _:
                c = {"not": {"enum": [None, "", [], {}]}}
        return {"properties": {self.field: c}, "required": [self.field]}


class RuleSpec(BaseModel):
    """when ALL conditions hold -> show these fields / require these fields."""
    model_config = ConfigDict(extra="forbid")
    when: list[Condition] = Field(min_length=1)
    show: list[str] = []
    require: list[str] = []

    def ok(self, data: dict) -> bool:
        return all(c.ok(data) for c in self.when)

    def schema(self) -> dict:
        parts = [c.schema() for c in self.when]
        return parts[0] if len(parts) == 1 else {"allOf": parts}


class LayoutRow(BaseModel):
    """One row of the form grid: `columns` equal cells, `fields` fill them left to right."""
    model_config = ConfigDict(extra="forbid")
    columns: int = Field(1, ge=1, le=4)
    fields: list[str] = []


class FormOverlay(BaseModel):
    model_config = ConfigDict(extra="forbid")
    fields: dict[str, FieldOverlay] = {}
    order: list[str] | None = None
    # rows top to bottom; fields not listed follow, one per 1-column row, in `order`/schema order.
    # A layer with a layout REPLACES the layout of the layers below (rows are not mergeable).
    layout: list[LayoutRow] | None = None
    rules: list[RuleSpec] = []


# --------------------------------------------------------------------------- #
# Guard: an overlay may customise, never break or loosen the code's contract.
# Call it when loading YAML at startup AND when an admin saves in the UI.
# --------------------------------------------------------------------------- #
def check_overlay(base: type[BaseModel], overlay: FormOverlay) -> list[str]:
    schema = base.model_json_schema()
    props, required = schema["properties"], set(schema.get("required", []))
    errors: list[str] = []

    def known(name: str, where: str) -> bool:
        if name not in props:
            errors.append(f"{where}: unknown field {name!r}")
            return False
        return True

    for name, fo in overlay.fields.items():
        if not known(name, "fields"):
            continue
        prop = _flatten_optional(props[name])
        kind = kind_of(prop)
        if fo.widget and kind not in WIDGETS.get(fo.widget, set()):
            errors.append(f"{name}: widget {fo.widget!r} can't render {kind} fields")
        if fo.required is False and name in required:
            errors.append(f"{name}: required in code, can't be made optional")
        if fo.hidden and (name in required or fo.required):
            errors.append(f"{name}: a required field can't be hidden")
        if fo.choices is not None:
            allowed = prop.get("enum") or prop.get("items", {}).get("enum")
            if allowed is None:
                errors.append(f"{name}: choices only apply to enum fields")
            elif extra := set(fo.choices) - set(allowed):
                errors.append(f"{name}: choices {sorted(extra)} not allowed by code")
        lo = prop.get("minimum", prop.get("exclusiveMinimum"))
        hi = prop.get("maximum", prop.get("exclusiveMaximum"))
        if fo.min is not None and lo is not None and fo.min < lo:
            errors.append(f"{name}: min {fo.min} is looser than code ({lo})")
        if fo.max is not None and hi is not None and fo.max > hi:
            errors.append(f"{name}: max {fo.max} is looser than code ({hi})")

    for name in overlay.order or []:
        known(name, "order")
    placed: dict[str, int] = {}
    for i, row in enumerate(overlay.layout or []):
        for name in row.fields:
            if not known(name, f"layout[{i}]"):
                continue
            if name in placed:
                errors.append(f"layout[{i}]: field {name!r} is already in two rows (row {placed[name]})")
            placed[name] = i
            span = overlay.fields.get(name, FieldOverlay()).span
            if span is not None and span > row.columns:
                errors.append(f"{name}: span {span} is wider than its row ({row.columns} columns)")
    for i, rule in enumerate(overlay.rules):
        for c in rule.when:
            known(c.field, f"rules[{i}].when")
        for name in rule.show + rule.require:
            known(name, f"rules[{i}]")
    return errors


# --------------------------------------------------------------------------- #
# Merge layers. Later overlays win, attribute by attribute; rules accumulate.
# --------------------------------------------------------------------------- #
def merge(*overlays: FormOverlay) -> FormOverlay:
    fields: dict[str, dict] = {}
    order, rules, layout = None, [], None
    for ov in overlays:
        for name, fo in ov.fields.items():
            fields.setdefault(name, {}).update(fo.model_dump(exclude_none=True))
        order = ov.order or order
        layout = ov.layout or layout
        rules += ov.rules
    return FormOverlay(fields={k: FieldOverlay(**v) for k, v in fields.items()},
                       order=order, layout=layout, rules=rules)


# --------------------------------------------------------------------------- #
# Resolve: one merged overlay -> validation model + JSON Forms spec.
# --------------------------------------------------------------------------- #
class ResolvedForm(BaseModel):
    model_config = ConfigDict(arbitrary_types_allowed=True)
    model: type[BaseModel]
    schema_: dict
    uischema: dict


def validation_errors(exc: ValidationError, values: Any) -> list[dict]:
    """Pydantic errors -> [{path, message}] with union tags dropped from the path.

    A discriminated union reports ("address", "FR", "postal_code"); the UI addresses the same
    field as ["address", "postal_code"]. A string segment that is not a key of the value being
    walked (and is not the last one) is such a tag.
    """
    out = []
    for e in exc.errors():
        loc, path, cur = e["loc"], [], values
        for i, seg in enumerate(loc):
            last = i == len(loc) - 1
            if isinstance(cur, dict) and seg not in cur and isinstance(seg, str) and not last:
                continue
            path.append(str(seg))
            try:
                cur = cur[seg]
            except (KeyError, IndexError, TypeError):
                cur = None
        out.append({"path": path, "message": e["msg"]})
    return out


def _strip_none(tp):
    if get_origin(tp) in (Union, _types.UnionType):
        args = tuple(a for a in get_args(tp) if a is not type(None))
        return args[0] if len(args) == 1 else Union[args]
    return tp


def _rules_validator(rules: list[RuleSpec], defaults: dict[str, Any]):
    def apply(self):
        data = self.__dict__
        missing = []
        for r in rules:
            if not r.ok(data):
                for f in r.show:           # hidden -> discard what was sent
                    object.__setattr__(self, f, defaults[f]())
                continue
            missing += [f for f in r.require if data.get(f) in (None, "", [], {})]
        if missing:
            raise PydanticCustomError("conditional_required", "Required: {fields}",
                                      {"fields": ", ".join(dict.fromkeys(missing))})
        return self
    return model_validator(mode="after")(apply)


def resolve(base: type[BaseModel], overlay: FormOverlay, name: str = "") -> ResolvedForm:
    if errors := check_overlay(base, overlay):
        raise ValueError(f"Invalid overlay for {base.__name__}: {errors}")

    # ---- 1. validation model -------------------------------------------- #
    overrides: dict[str, Any] = {}
    for fname, fo in overlay.fields.items():
        if fo.required is None and fo.choices is None and fo.min is None and fo.max is None:
            continue
        fi = base.model_fields[fname]._copy()
        ann = fi.annotation
        if fo.required:
            ann = _strip_none(ann)
            fi.default, fi.default_factory = PydanticUndefined, None
        if fo.choices is not None:
            inner = Literal[tuple(fo.choices)]
            ann = list[inner] if get_origin(_strip_none(ann)) is list else inner
            if not fo.required and fi.is_required() is False:
                ann = ann | None if fi.default is None else ann
        constraints = {k: int(v) if float(v).is_integer() else v
                       for k, v in (("ge", fo.min), ("le", fo.max)) if v is not None}
        if constraints:
            ann = Annotated[ann, Field(**constraints)]
        fi.annotation = ann
        overrides[fname] = (ann, fi)

    validators = {}
    if overlay.rules:
        defaults = {f: (lambda fi=base.model_fields[f]: fi.get_default(call_default_factory=True))
                    for r in overlay.rules for f in r.show}
        validators["_overlay_rules"] = _rules_validator(overlay.rules, defaults)

    model = base
    if overrides or validators:
        model = create_model(f"{base.__name__}__{name or 'custom'}", __base__=base,
                             __validators__=validators, **overrides)

    # ---- 2. UI spec, derived from the SAME model -------------------------- #
    schema = model.model_json_schema()
    props = schema["properties"]
    for k in list(props):
        props[k] = _flatten_optional(props[k])

    conds = []
    for r in overlay.rules:
        if r.require:
            then: dict = {"required": r.require}
            arrays = {f: {"minItems": 1} for f in r.require if props[f].get("type") == "array"}
            if arrays:
                then["properties"] = arrays
            conds.append({"if": r.schema(), "then": then})
    if conds:
        schema["allOf"] = conds

    shown_when = {f: r for r in overlay.rules for f in r.show}
    order = overlay.order or list(props)
    order += [f for f in props if f not in order]
    controls: dict[str, dict] = {}
    for fname in order:
        fo = overlay.fields.get(fname, FieldOverlay())
        if fo.hidden:
            continue
        hints = props[fname].pop("x-ui", {})
        control: dict = {"type": "Control", "scope": f"#/properties/{fname}"}
        if fo.label:
            control["label"] = fo.label
        options = {"widget": fo.widget or hints.get("widget") or default_widget(props[fname])}
        for key in ("help", "placeholder"):
            if val := getattr(fo, key) or hints.get(key):
                options[key] = val
        control["options"] = options
        if fname in shown_when:
            control["rule"] = {"effect": "SHOW",
                               "condition": {"scope": "#", "schema": shown_when[fname].schema()}}
        controls[fname] = control

    elements = _layout_elements(overlay, controls)
    return ResolvedForm(model=model, schema_=schema,
                        uischema={"type": "VerticalLayout", "elements": elements})


def _layout_elements(overlay: FormOverlay, controls: dict[str, dict]) -> list[dict]:
    """Controls (visible ones, in order) -> flat list, or HorizontalLayout rows when a layout is set."""
    if not overlay.layout:
        return list(controls.values())
    rows = [(r.columns, [n for n in r.fields if n in controls]) for r in overlay.layout]
    listed = {n for r in overlay.layout for n in r.fields}
    rows += [(1, [n]) for n in controls if n not in listed]
    out = []
    for columns, names in rows:
        if not names:
            continue        # all hidden: the row (its empty cells) is not rendered
        spans = [min(overlay.fields.get(n, FieldOverlay()).span or 1, columns) for n in names]
        out.append({"type": "HorizontalLayout",
                    "elements": [controls[n] for n in names],
                    "options": {"columns": columns, "spans": spans}})
    return out


# =========================================================================== #
# Demo
# =========================================================================== #
if __name__ == "__main__":
    import yaml

    def ui(**hints):
        return {"x-ui": hints}

    Allergen = Literal["gluten", "peanuts", "lactose", "shellfish", "eggs", "soy"]

    # ---- Layer 0: code --------------------------------------------------- #
    class Registration(BaseModel):
        name: str = Field(min_length=1, title="Name")
        email: str | None = Field(None, json_schema_extra=ui(placeholder="you@company.com"))
        age: int = Field(ge=0, le=120)
        has_allergies: bool = Field(False, title="I have allergies")
        allergies: list[Allergen] = Field(default_factory=list, title="Which ones?")
        comment: str | None = Field(None, json_schema_extra=ui(widget="textarea"))

    # ---- Layers 2+: YAML (later: DB rows edited in an admin UI) ---------- #
    PRODUCT_DEFAULTS = FormOverlay.model_validate(yaml.safe_load("""
    rules:
      - when: [{field: has_allergies, op: eq, value: true}]
        show: [allergies]
        require: [allergies]
    """))

    ACME = FormOverlay.model_validate(yaml.safe_load("""
    fields:
      email:     {required: true, label: "Work email"}
      age:       {min: 18, widget: slider}
      allergies: {choices: [gluten, peanuts], widget: multiselect}
      comment:   {hidden: true}
    order: [name, email, age, has_allergies, allergies]
    """))

    BROKEN = FormOverlay.model_validate(yaml.safe_load("""
    fields:
      name:  {required: false, hidden: true}
      age:   {max: 200, widget: switch}
      emial: {label: typo}
      allergies: {choices: [chocolate]}
    """))

    print("== check_overlay(BROKEN):")
    for e in check_overlay(Registration, BROKEN):
        print("  -", e)

    globex = resolve(Registration, merge(PRODUCT_DEFAULTS), "globex")
    acme = resolve(Registration, merge(PRODUCT_DEFAULTS, ACME), "acme")

    def attempt(form, data):
        try:
            return form.model.model_validate(data).model_dump()
        except ValidationError as e:
            return [f"{'.'.join(map(str, x['loc'])) or 'form'}: {x['msg']}" for x in e.errors()]

    sample = {"name": "Ada", "age": 16, "has_allergies": True, "allergies": ["eggs"]}
    print("\n== globex:", attempt(globex, sample))
    print("== acme:  ", attempt(acme, sample))
    print("== acme ok:", attempt(acme, {"name": "Ada", "email": "a@acme.com", "age": 30,
                                        "has_allergies": False, "allergies": ["gluten"]}))

    print("\n== acme uischema:")
    print(json.dumps(acme.uischema, indent=1))
    print("\n== acme schema properties (age, allergies, email):")
    print(json.dumps({k: acme.schema_["properties"][k] for k in ("age", "allergies", "email")}, indent=1))
    print("required:", acme.schema_["required"])

    print("\n== the admin editor itself is a generated form (FormOverlay schema keys):")
    print(list(FieldOverlay.model_json_schema()["properties"]))
