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

import copy
import json
import re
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
    "input-otp": {"string"},
    "input-group": {"string", "integer", "number"},
    "toggle": {"boolean"},
    "toggle-group": {"enum"},
    "native-select": {"enum"},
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
    """`field` is a field name or a dotted path (`address.has_cedex`). It is tested on the object that
    holds it (here: `address`), so ok()/schema() work on that object and use the last segment."""
    model_config = ConfigDict(extra="forbid")
    field: str
    op: Literal["eq", "in", "filled"] = "eq"
    value: Any = None

    @property
    def path(self) -> tuple[str, ...]:
        return tuple(self.field.split("."))

    def ok(self, data: dict) -> bool:
        v = data.get(self.path[-1])
        if self.op == "eq":
            return v == self.value
        if self.op == "in":
            return v in self.value
        return v not in (None, "", [], {})

    def schema(self) -> dict:
        leaf = self.path[-1]
        match self.op:
            case "eq":
                c = {"const": self.value}
            case "in":
                c = {"enum": list(self.value)}
            case _:
                c = {"not": {"enum": [None, "", [], {}]}}
        return {"properties": {leaf: c}, "required": [leaf]}


class RuleSpec(BaseModel):
    """when ALL conditions hold -> show these fields / require these fields.

    Fields are names or dotted paths. The conditions are evaluated on ONE object (their common parent,
    `level`: () for the form itself, ("address",) for `address.has_cedex`); show/require sit at or
    below that level. check_overlay enforces both."""
    model_config = ConfigDict(extra="forbid")
    when: list[Condition] = Field(min_length=1)
    show: list[str] = []
    require: list[str] = []

    @property
    def level(self) -> tuple[str, ...]:
        return self.when[0].path[:-1]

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
    # Rows for an object/union container, keyed by its dotted path (`address`, `payment.card`).
    # Fields are relative to that container. A row may name a field only one union branch declares;
    # other branches drop it. A layer with an entry REPLACES lower layers' entry for that parent only.
    nested_layouts: dict[str, list[LayoutRow]] = {}
    rules: list[RuleSpec] = []


# --------------------------------------------------------------------------- #
# Dotted paths: walk a model's JSON Schema through nested models and discriminated unions.
# --------------------------------------------------------------------------- #
def _deref(node: dict, defs: dict) -> dict:
    while isinstance(node, dict) and "$ref" in node:
        target = defs.get(node["$ref"].rsplit("/", 1)[-1], {})
        node = {**target, **{k: v for k, v in node.items() if k != "$ref"}}
    return node


def object_schemas(prop: dict, defs: dict) -> list[dict]:
    """Object schemas a property can hold: $ref resolved, Optional unwrapped, union branches expanded."""
    node = _deref(_flatten_optional(_deref(prop, defs)), defs)
    for key in ("oneOf", "anyOf"):
        if key in node:
            return [o for m in node[key] if m.get("type") != "null" for o in object_schemas(m, defs)]
    if len(node.get("allOf", [])) == 1:
        return object_schemas(node["allOf"][0], defs)
    return [node] if "properties" in node else []


def lookup(schema: dict, path: tuple[str, ...]) -> list[tuple[dict, bool]]:
    """Every declaration of `path` as (property schema, required in code): one per union branch declaring it."""
    defs = schema.get("$defs", {})
    objs = [schema]
    for seg in path[:-1]:
        objs = [o for parent in objs if seg in parent.get("properties", {})
                for o in object_schemas(parent["properties"][seg], defs)]
    return [(o["properties"][path[-1]], path[-1] in o.get("required", []))
            for o in objs if path[-1] in o.get("properties", {})]


def _property_objects(prop: dict, defs: dict) -> list[tuple[str | None, dict]]:
    """(definition name, object schema) for every object `prop` can hold. The name is None for an
    inline object. Unlike `object_schemas` this keeps the actual `$defs` objects, so callers can
    mutate one branch's schema without going through a copy."""
    node = _flatten_optional(prop)
    if "$ref" in node:
        key = node["$ref"].rsplit("/", 1)[-1]
        target = defs.get(key)
        return [(key, target)] if isinstance(target, dict) else []
    for key in ("oneOf", "anyOf"):
        if key in node:
            return [o for m in node[key] if m.get("type") != "null" for o in _property_objects(m, defs)]
    if len(node.get("allOf", [])) == 1 and "properties" not in node:
        return _property_objects(node["allOf"][0], defs)
    return [(None, node)] if "properties" in node else []


def _parent_properties(schema: dict, path: tuple[str, ...], defs: dict) -> list[dict]:
    """The property schema(s) of a dotted path, ready for a `nested_layouts` entry."""
    holders = [schema]
    for seg in path[:-1]:
        holders = [obj for h in holders if seg in h.get("properties", {})
                   for _, obj in _property_objects(h["properties"][seg], defs)]
    return [h["properties"][path[-1]] for h in holders if path[-1] in h.get("properties", {})]


# --------------------------------------------------------------------------- #
# Guard: an overlay may customise, never break or loosen the code's contract.
# Call it when loading YAML at startup AND when an admin saves in the UI.
# --------------------------------------------------------------------------- #
def check_overlay(base: type[BaseModel], overlay: FormOverlay) -> list[str]:
    schema = base.model_json_schema()
    props = schema["properties"]
    errors: list[str] = []

    def known(name: str, where: str) -> bool:
        if name not in props:
            errors.append(f"{where}: unknown field {name!r}")
            return False
        return True

    def declared(name: str, where: str) -> list[tuple[dict, bool]]:
        found = lookup(schema, tuple(name.split(".")))
        if not found:
            errors.append(f"{where}: unknown field {name!r}")
        return found

    for name, fo in overlay.fields.items():
        found = declared(name, "fields")
        # tighten-only must hold in EVERY branch declaring the field
        for raw, in_code in found:
            prop = _flatten_optional(raw)
            kind = kind_of(prop)
            if fo.widget and kind not in WIDGETS.get(fo.widget, set()):
                errors.append(f"{name}: widget {fo.widget!r} can't render {kind} fields")
            if fo.required is False and in_code:
                errors.append(f"{name}: required in code, can't be made optional")
            if fo.hidden and (in_code or fo.required):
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
    errors[:] = list(dict.fromkeys(errors))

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

    for parent, rows in overlay.nested_layouts.items():
        where = f"nested_layouts[{parent}]"
        path = tuple(parent.split("."))
        if not parent or any(not seg for seg in path):
            errors.append(f"{where}: parent path can't be empty")
            continue
        props = _parent_properties(schema, path, schema.get("$defs", {}))
        objs = [o for prop in props for _, o in _property_objects(prop, schema.get("$defs", {}))]
        if not objs:
            errors.append(f"{where}: unknown parent")
            continue
        declared = {name for obj in objs for name in obj.get("properties", {})}
        placed: dict[str, int] = {}
        for i, row in enumerate(rows):
            for name in row.fields:
                if name not in declared:
                    errors.append(f"{where}: unknown field {name!r}")
                    continue
                if name in placed:
                    errors.append(f"{where}: field {name!r} is already in two rows (row {placed[name]})")
                    continue
                placed[name] = i
                span = overlay.fields.get(f"{parent}.{name}", FieldOverlay()).span
                if span is not None and span > row.columns:
                    errors.append(
                        f"{where}: field {name!r}: span {span} is wider than its row ({row.columns} columns)")
    errors[:] = list(dict.fromkeys(errors))

    for i, rule in enumerate(overlay.rules):
        ok = all([bool(declared(c.field, f"rules[{i}].when")) for c in rule.when])
        ok &= all([bool(declared(n, f"rules[{i}]")) for n in rule.show + rule.require])
        if not ok:
            continue
        if len({c.path[:-1] for c in rule.when}) > 1:
            errors.append(f"rules[{i}]: conditions must test fields of one object level")
            continue
        for name in rule.show + rule.require:
            if tuple(name.split("."))[:len(rule.level)] != rule.level or len(name.split(".")) <= len(rule.level):
                where = ".".join(rule.level) or "the form"
                errors.append(f"rules[{i}]: {name!r} is not inside {where} (where the conditions are tested)")
    return errors


# --------------------------------------------------------------------------- #
# Merge layers. Later overlays win, attribute by attribute; rules accumulate.
# --------------------------------------------------------------------------- #
def merge(*overlays: FormOverlay) -> FormOverlay:
    fields: dict[str, dict] = {}
    order, rules, layout = None, [], None
    nested: dict[str, list[LayoutRow]] = {}
    for ov in overlays:
        for name, fo in ov.fields.items():
            fields.setdefault(name, {}).update(fo.model_dump(exclude_none=True))
        order = ov.order or order
        layout = ov.layout or layout
        # per-parent replacement: parents absent from a layer keep the entry below
        nested.update(ov.nested_layouts)
        rules += ov.rules
    return FormOverlay(fields={k: FieldOverlay(**v) for k, v in fields.items()},
                       order=order, layout=layout, nested_layouts=nested, rules=rules)


# --------------------------------------------------------------------------- #
# Resolve: one merged overlay -> validation model + JSON Forms spec.
# --------------------------------------------------------------------------- #
class ResolvedForm(BaseModel):
    model_config = ConfigDict(arbitrary_types_allowed=True)
    model: type[BaseModel]
    schema_: dict
    uischema: dict
    rules: list[RuleSpec] = []      # the merged overlay's rules (exporters need which fields a rule requires)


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


def required_error(*paths: tuple) -> ValidationError:
    """A ValidationError with one "Required" line per path. Raised from a model validator it lands
    at those paths (prefixed by the model's own location), e.g. ("address", "cedex")."""
    return ValidationError.from_exception_data("Required", [
        {"type": PydanticCustomError("conditional_required", "Required"), "loc": tuple(p), "input": None}
        for p in paths])


_EMPTY = (None, "", [], {})
_MISSING = object()


def _holder(root: BaseModel, path: tuple[str, ...]):
    """The model instance holding the last segment of `path` (None when a parent is absent)."""
    cur: Any = root
    for seg in path[:-1]:
        cur = getattr(cur, seg, None) if isinstance(cur, BaseModel) else None
    return cur if isinstance(cur, BaseModel) else None


def _rules_validator(rules: list[RuleSpec]):
    """Rules on dotted paths. A rule's conditions are tested on the object at its level; hidden
    (`show`) fields are reset to their default, required ones must be filled. Targets a branch does
    not declare are ignored (dotted paths apply to whichever branch declares the field)."""
    def apply(self):
        missing: list[tuple[str, ...]] = []
        for r in rules:
            scope = _holder(self, (*r.level, ""))   # the object the conditions test
            if scope is None:
                continue
            ok = r.ok(scope.__dict__)
            for name in (r.require if ok else r.show):
                path = tuple(name.split("."))
                holder = _holder(self, path)
                if holder is None or path[-1] not in type(holder).model_fields:
                    continue
                if ok:
                    if getattr(holder, path[-1]) in _EMPTY:
                        missing.append(path)
                else:                      # hidden -> discard what was sent
                    fi = type(holder).model_fields[path[-1]]
                    object.__setattr__(holder, path[-1], fi.get_default(call_default_factory=True))
        if missing:
            raise required_error(*dict.fromkeys(missing))
        return self
    return model_validator(mode="after")(apply)


def _map_models(tp, fn):
    """Rebuild an annotation with every Pydantic model in it replaced by fn(model)."""
    origin = get_origin(tp)
    if origin is Annotated:
        inner, *meta = get_args(tp)
        return Annotated[(_map_models(inner, fn), *meta)]
    if origin in (Union, _types.UnionType):
        return Union[tuple(_map_models(a, fn) for a in get_args(tp))]
    if origin is list:
        return list[_map_models(get_args(tp)[0], fn)]
    if isinstance(tp, type) and issubclass(tp, BaseModel):
        return fn(tp)
    return tp


def _tightens(fo: FieldOverlay) -> bool:
    return not (fo.required is None and fo.choices is None and fo.min is None and fo.max is None)


def _derive(model: type[BaseModel], entries: dict[tuple[str, ...], FieldOverlay], name: str,
            prefix: tuple[str, ...] = ()) -> type[BaseModel]:
    """`model` with the tightening overlays of `entries` (paths relative to it) applied; nested
    models are derived the same way. Fields a model does not declare are skipped, so one path can
    serve every union branch declaring it. Returns `model` itself when nothing applies."""
    here = {p[0]: fo for p, fo in entries.items() if len(p) == 1 and _tightens(fo)}
    below: dict[str, dict[tuple[str, ...], FieldOverlay]] = {}
    for p, fo in entries.items():
        if len(p) > 1:
            below.setdefault(p[0], {})[p[1:]] = fo
    overrides: dict[str, Any] = {}
    for fname in [*here, *(k for k in below if k not in here)]:
        if fname not in model.model_fields:
            continue
        fi = model.model_fields[fname]._copy()
        ann = fi.annotation
        if fname in below:
            sub, at = below[fname], (*prefix, fname)
            ann = _map_models(ann, lambda cls: _derive(cls, sub, f"{cls.__name__}__{'_'.join(at)}", at))
        if fo := here.get(fname):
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
        if ann is fi.annotation and fname not in here:
            continue
        fi.annotation = ann
        overrides[fname] = (ann, fi)
    if not overrides:
        return model
    return create_model(name, __base__=model, **overrides)


def _scope(path: tuple[str, ...]) -> str:
    return "#" + "".join(f"/properties/{s}" for s in path)


def _wrap(level: tuple[str, ...], inner: dict) -> dict:
    """`inner` (a schema for the object at `level`) as a schema for the form: each step must be an object."""
    for seg in reversed(level):
        inner = {"properties": {seg: {"type": "object", **inner}}, "required": [seg]}
    return inner


def _require_schema(rel: list[tuple[str, ...]], code: dict, level: tuple[str, ...]) -> dict:
    """`then` part: the paths (relative to `level`) must be present; arrays need an item."""
    out: dict = {}
    sub: dict[str, list[tuple[str, ...]]] = {}
    for p in rel:
        if len(p) == 1:
            out.setdefault("required", []).append(p[0])
            found = lookup(code, (*level, *p))
            if found and _flatten_optional(found[0][0]).get("type") == "array":
                out.setdefault("properties", {})[p[0]] = {"minItems": 1}
        else:
            sub.setdefault(p[0], []).append(p[1:])
    for seg, paths in sub.items():
        inner = _require_schema(paths, code, (*level, seg))
        out.setdefault("properties", {})[seg] = {"type": "object", **inner}
        out.setdefault("required", []).append(seg)
    return out


def _filtered_rows(rows: list[LayoutRow], obj: dict) -> list[dict]:
    """Rows of `obj`'s layout: fields it declares, in row order; rows left without fields dropped."""
    declared = obj.get("properties", {})
    out = []
    for row in rows:
        fields = [name for name in row.fields if name in declared]
        if fields:
            out.append({"columns": row.columns, "fields": fields})
    return out


def _repoint(node: Any, old: str, new: str) -> None:
    """Rewrite `$ref`s (and discriminator mappings) from `old` to `new` inside one property schema."""
    if isinstance(node, dict):
        if node.get("$ref") == old:
            node["$ref"] = new
        mapping = node.get("mapping")
        if isinstance(mapping, dict):
            for k, v in mapping.items():
                if v == old:
                    mapping[k] = new
        for v in node.values():
            _repoint(v, old, new)
    elif isinstance(node, list):
        for v in node:
            _repoint(v, old, new)


def _clone_branch(prop: dict, defs: dict, key: str, parent: str, source: dict) -> str:
    """Give `prop` its own copy of the pristine `source[key]` (another parent customised `defs[key]`)."""
    base = f"{key}__" + re.sub(r"[^0-9A-Za-z_]+", "_", parent)
    new, n = base, 2
    while new in defs:
        new, n = f"{base}_{n}", n + 1
    defs[new] = copy.deepcopy(source[key])
    _repoint(prop, f"#/$defs/{key}", f"#/$defs/{new}")
    return new


def _ref_counts(node: Any, counts: dict[str, int]) -> None:
    """How often each `$defs` object is referenced in a schema (a count above one means it is shared)."""
    if isinstance(node, dict):
        ref = node.get("$ref")
        if isinstance(ref, str) and ref.startswith("#/$defs/"):
            key = ref.rsplit("/", 1)[-1]
            counts[key] = counts.get(key, 0) + 1
        for v in node.values():
            _ref_counts(v, counts)
    elif isinstance(node, list):
        for v in node:
            _ref_counts(v, counts)


def _apply_nested_layouts(schema: dict, overlay: FormOverlay) -> None:
    """Write every `nested_layouts[parent]` into the object schema(s) that parent property holds.

    Rows are filtered per object (a union branch keeps only what it declares) and `x-ui.layout` is
    merged over the object's existing hint. Branch objects share `$defs`: a branch used by a parent
    the overlay does not customise is left untouched (the customised parent gets a clone), and two
    customised parents never overwrite each other's layout."""
    if not overlay.nested_layouts:
        return
    defs = schema.get("$defs", {})
    pristine = copy.deepcopy(defs)
    refs: dict[str, int] = {}
    _ref_counts(schema, refs)

    # Which overlay parents target each definition, decided before anything is mutated.
    users: dict[str, list[str]] = {}
    props: dict[str, list[dict]] = {}
    for parent in overlay.nested_layouts:
        props[parent] = _parent_properties(schema, tuple(parent.split(".")), defs)
        for prop in props[parent]:
            for key, _ in _property_objects(prop, defs):
                if key is not None and parent not in users.setdefault(key, []):
                    users[key].append(parent)

    claimed: dict[str, str] = {}
    for parent, rows in overlay.nested_layouts.items():
        for prop in props[parent]:
            for key, obj in _property_objects(prop, defs):
                if key is not None:
                    # shared with a parent the overlay leaves alone, or taken by another parent
                    clone = key not in users or refs.get(key, 0) > len(users[key])
                    if clone or claimed.get(key, parent) != parent:
                        key = _clone_branch(prop, defs, key, parent, pristine)
                        obj = defs[key]
                    claimed[key] = parent
                layout = _filtered_rows(rows, obj)
                obj["x-ui"] = {**obj.get("x-ui", {}), "layout": layout}
                for row in layout:
                    for name in row["fields"]:
                        span = overlay.fields.get(f"{parent}.{name}", FieldOverlay()).span
                        if span is not None:
                            field = obj["properties"][name]
                            field["x-ui"] = {**field.get("x-ui", {}), "span": span}


def resolve(base: type[BaseModel], overlay: FormOverlay, name: str = "") -> ResolvedForm:
    if errors := check_overlay(base, overlay):
        raise ValueError(f"Invalid overlay for {base.__name__}: {errors}")

    # ---- 1. validation model -------------------------------------------- #
    entries = {tuple(k.split(".")): fo for k, fo in overlay.fields.items()}
    model = _derive(base, entries, f"{base.__name__}__{name or 'custom'}")
    if overlay.rules:
        model = create_model(f"{base.__name__}__{name or 'custom'}", __base__=model,
                             __validators__={"_overlay_rules": _rules_validator(overlay.rules)})

    # ---- 2. UI spec, derived from the SAME model -------------------------- #
    schema = model.model_json_schema()
    props = schema["properties"]
    for k in list(props):
        props[k] = _flatten_optional(props[k])

    _apply_nested_layouts(schema, overlay)

    conds = []
    for r in overlay.rules:
        if r.require:
            rel = [tuple(f.split("."))[len(r.level):] for f in r.require]
            conds.append({"if": _wrap(r.level, r.schema()),
                          "then": _wrap(r.level, _require_schema(rel, schema, r.level))})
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
        if fname in overlay.nested_layouts and "layout" in hints:
            # a plain nested object keeps its rows on the schema (the object renderer reads them)
            props[fname]["x-ui"] = {"layout": hints["layout"]}
        control: dict = {"type": "Control", "scope": f"#/properties/{fname}"}
        if fo.label:
            control["label"] = fo.label
        options = {"widget": fo.widget or hints.get("widget") or default_widget(props[fname])}
        for key in ("help", "placeholder"):
            if val := getattr(fo, key) or hints.get(key):
                options[key] = val
        control["options"] = options
        if fname in shown_when:
            control["rule"] = _show_rule(shown_when[fname])
        controls[fname] = control

    # nested fields: customised ones and rule targets, as Controls in the parent control's `detail`
    nested: dict[str, list[dict]] = {}
    for key in dict.fromkeys([*(k for k in overlay.fields if "." in k), *(f for f in shown_when if "." in f)]):
        path = tuple(key.split("."))
        if path[0] not in controls:
            continue
        fo = overlay.fields.get(key, FieldOverlay())
        nc: dict = {"type": "Control", "scope": _scope(path)}
        if fo.label:
            nc["label"] = fo.label
        nopts = {k: v for k, v in (("widget", fo.widget), ("help", fo.help), ("placeholder", fo.placeholder),
                                   ("hidden", True if fo.hidden else None)) if v is not None}
        nc["options"] = nopts
        if key in shown_when:
            nc["rule"] = _show_rule(shown_when[key])
        nested.setdefault(path[0], []).append(nc)
    for top, elements in nested.items():
        controls[top]["options"]["detail"] = {"type": "VerticalLayout", "elements": elements}

    elements = _layout_elements(overlay, controls)
    return ResolvedForm(model=model, schema_=schema,
                        uischema={"type": "VerticalLayout", "elements": elements}, rules=overlay.rules)


def _show_rule(r: RuleSpec) -> dict:
    return {"effect": "SHOW", "condition": {"scope": _scope(r.level), "schema": r.schema()}}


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
