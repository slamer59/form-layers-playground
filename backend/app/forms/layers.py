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
    # A row holds fields of ONE scope: top-level names, or dotted paths that all share a parent
    # (`address.postal_code`, `address.city`). Dotted rows lay out that object/branch instead of the
    # form. Fields not listed for a scope follow, one per 1-column row. A layer with a layout
    # REPLACES the layout of the layers below (rows are not mergeable).
    layout: list[LayoutRow] | None = None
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
    """The property schema(s) of a dotted path, ready for a nested `layout` scope."""
    holders = [schema]
    for seg in path[:-1]:
        holders = [obj for h in holders if seg in h.get("properties", {})
                   for _, obj in _property_objects(h["properties"][seg], defs)]
    return [h["properties"][path[-1]] for h in holders if path[-1] in h.get("properties", {})]


def _row_scope(row: LayoutRow) -> tuple[str, ...]:
    """The parent a row lays out: () for top-level rows, e.g. ("address",) for `address.city`."""
    return tuple(row.fields[0].split("."))[:-1] if row.fields else ()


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
    placed: dict[tuple[str, ...], dict[str, int]] = {}
    for i, row in enumerate(overlay.layout or []):
        scopes = {tuple(name.split("."))[:-1] for name in row.fields}
        if len(scopes) > 1:
            errors.append(f"layout[{i}]: fields must share one scope (one parent or the top level)")
            continue
        scope = next(iter(scopes)) if scopes else ()
        for name in row.fields:
            if not declared(name, f"layout[{i}]"):
                continue
            leaf = name.rsplit(".", 1)[-1]
            seen = placed.setdefault(scope, {})
            if leaf in seen:
                errors.append(f"layout[{i}]: field {name!r} is already in two rows (row {seen[leaf]})")
                continue
            seen[leaf] = i
            span = overlay.fields.get(name, FieldOverlay()).span
            if span is not None and span > row.columns:
                errors.append(f"{name}: span {span} is wider than its row ({row.columns} columns)")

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


def _branch_rows(rows: list[LayoutRow], obj: dict) -> list[dict]:
    """One branch's layout: its declared fields of each scoped row (rows left empty dropped), then
    every field no row lists, one per 1-column row (the top-level rule)."""
    declared = obj.get("properties", {})
    out: list[dict] = []
    listed: set[str] = set()
    for row in rows:
        fields = [name.rsplit(".", 1)[-1] for name in row.fields
                  if name.rsplit(".", 1)[-1] in declared]
        if fields:
            out.append({"columns": row.columns, "fields": fields})
            listed.update(fields)
    out += [{"columns": 1, "fields": [name]} for name in declared if name not in listed]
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


def _clone_branch(prop: dict, defs: dict, key: str, scope: tuple[str, ...], source: dict) -> str:
    """Give `prop` its own copy of the pristine `source[key]` (another scope customised `defs[key]`)."""
    base = f"{key}__" + re.sub(r"[^0-9A-Za-z_]+", "_", ".".join(scope))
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


def _apply_layouts(schema: dict, overlay: FormOverlay) -> None:
    """Write each dotted `layout` scope into the object schema(s) that parent property holds.

    Rows are filtered per object (a union branch keeps only what it declares) and unlisted branch
    fields follow one per 1-column row; `x-ui.layout` is merged over the object's existing hint and
    per-field spans land on the branch field schemas. Branch objects share `$defs`: a branch used by
    a parent the overlay does not customise is left untouched (the customised parent gets a clone),
    and two customised scopes never overwrite each other's layout."""
    scoped: dict[tuple[str, ...], list[LayoutRow]] = {}
    for row in overlay.layout or []:
        scope = _row_scope(row)
        if scope:
            scoped.setdefault(scope, []).append(row)
    if not scoped:
        return
    defs = schema.get("$defs", {})
    pristine = copy.deepcopy(defs)
    refs: dict[str, int] = {}
    _ref_counts(schema, refs)

    # Which layout scopes target each definition, decided before anything is mutated.
    users: dict[str, list[tuple[str, ...]]] = {}
    props: dict[tuple[str, ...], list[dict]] = {}
    for scope in scoped:
        props[scope] = _parent_properties(schema, scope, defs)
        for prop in props[scope]:
            for key, _ in _property_objects(prop, defs):
                if key is not None and scope not in users.setdefault(key, []):
                    users[key].append(scope)

    claimed: dict[str, tuple[str, ...]] = {}
    for scope, rows in scoped.items():
        for prop in props[scope]:
            for key, obj in _property_objects(prop, defs):
                if key is not None:
                    # shared with a parent the overlay leaves alone, or taken by another scope
                    clone = key not in users or refs.get(key, 0) > len(users[key])
                    if clone or claimed.get(key, scope) != scope:
                        key = _clone_branch(prop, defs, key, scope, pristine)
                        obj = defs[key]
                    claimed[key] = scope
                layout = _branch_rows(rows, obj)
                obj["x-ui"] = {**obj.get("x-ui", {}), "layout": layout}
                # Every renderer walks properties in schema order, so make that order match the rows
                # (listed fields row by row, then the unlisted ones appended one per row).
                listed = [name for row in layout for name in row["fields"]]
                props_in = obj["properties"]
                obj["properties"] = {
                    **{name: props_in[name] for name in listed if name in props_in},
                    **{name: field for name, field in props_in.items() if name not in listed},
                }
                prefix = ".".join(scope)
                for row in layout:
                    for name in row["fields"]:
                        span = overlay.fields.get(f"{prefix}.{name}", FieldOverlay()).span
                        if span is not None:
                            field = obj["properties"][name]
                            field["x-ui"] = {**field.get("x-ui", {}), "span": span}


def _flatten_unions(schema: dict, scoped: dict[tuple[str, ...], list[LayoutRow]] | None = None) -> set[str]:
    """Edit mode: a discriminated union becomes one object holding every branch's fields, so the
    renderers display all variations stacked instead of picking the branch of the current value.
    Returns the top-level properties whose union widget must be dropped (it no longer applies)."""
    defs = schema.get("$defs", {})

    def deref(node):
        for _ in range(20):
            if not isinstance(node, dict) or "$ref" not in node:
                break
            target = defs.get(str(node["$ref"]).rsplit("/", 1)[-1])
            if not isinstance(target, dict):
                break
            node = {**target, **{k: v for k, v in node.items() if k != "$ref"}}
        return node

    def merge(union: dict, path: tuple[str, ...]) -> dict:
        mapping = (union.get("discriminator") or {}).get("mapping") or {}
        tag_of = {str(ref): str(tag) for tag, ref in mapping.items()}
        properties: dict = {}
        required: list[str] = []
        variants: dict[str, list[str]] = {}
        branches = 0
        for member in union.get("oneOf") or []:
            branch = deref(member)
            if not isinstance(branch, dict):
                continue
            branches += 1
            tag = tag_of.get(str(member.get("$ref", ""))) or str(branch.get("title") or "")
            for name, val in (branch.get("properties") or {}).items():
                # copy: the branch schema is shared with the normal (non-edit) spec
                properties.setdefault(name, dict(val) if isinstance(val, dict) else val)
                variants.setdefault(name, []).append(tag)
            for name in branch.get("required") or []:
                if name not in required:
                    required.append(name)
        if len(tag_of) > 1 or branches > 1:
            for name, tags in variants.items():
                if len(tags) >= branches:
                    continue      # common to every variant: no need to say so
                prop = properties.get(name)
                if isinstance(prop, dict):
                    told = [t for t in dict.fromkeys(tags) if t]
                    if not prop.get("description"):
                        prop["description"] = f"{', '.join(told)} only"
                    prop["x-ui"] = {**(prop.get("x-ui") or {}), "variants": told}
        out: dict = {"type": "object", "properties": properties}
        rows = (scoped or {}).get(path)
        if rows:
            layout = []
            for row in rows:
                fields = [f.rsplit(".", 1)[-1] for f in row.fields if f.rsplit(".", 1)[-1] in properties]
                if fields:
                    layout.append({"columns": row.columns, "fields": fields})
            if layout:
                out["x-ui"] = {"layout": layout}
        for key in ("title",):
            if union.get(key):
                out[key] = union[key]
        if branches > 1:
            out["description"] = "Every country variation is shown in edit mode; each field notes the variants it belongs to."
        elif union.get("description"):
            out["description"] = union["description"]
        if required:
            out["required"] = required
        return out

    flattened: set[str] = set()

    def walk(node, prefix: tuple[str, ...] = (), top: bool = False):
        if not isinstance(node, dict):
            return
        props = node.get("properties")
        if isinstance(props, dict):
            for name, raw in list(props.items()):
                sub = deref(raw)
                path = prefix + (name,)
                if isinstance(sub, dict) and "oneOf" in sub and "discriminator" in sub:
                    props[name] = merge(sub, path)
                    if top:
                        flattened.add(name)
                    walk(props[name], path)
                else:
                    walk(raw, path)
        for key in ("oneOf", "anyOf", "allOf"):
            branches = node.get(key)
            if isinstance(branches, list):
                for branch in branches:
                    walk(branch, prefix)

    walk(schema, top=True)
    return flattened


def resolve(base: type[BaseModel], overlay: FormOverlay, name: str = "", show_hidden: bool = False) -> ResolvedForm:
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

    _apply_layouts(schema, overlay)
    flattened: set[str] = set()
    if show_hidden:
        scoped_rows: dict[tuple[str, ...], list[LayoutRow]] = {}
        for row in overlay.layout or []:
            scope = _row_scope(row)
            if scope:
                scoped_rows.setdefault(tuple(scope), []).append(row)
        flattened = _flatten_unions(schema, scoped_rows)
    nested_scopes = {scope[0] for scope in map(_row_scope, overlay.layout or []) if len(scope) == 1}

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
        if fo.hidden and not show_hidden:
            continue
        hints = props[fname].pop("x-ui", {})
        if fname in nested_scopes and "layout" in hints:
            # a plain nested object keeps its rows on the schema (the object renderer reads them)
            props[fname]["x-ui"] = {"layout": hints["layout"]}
        control: dict = {"type": "Control", "scope": f"#/properties/{fname}"}
        if fo.label:
            control["label"] = fo.label
        # A flattened union is a plain object now: its union widget would render nothing useful.
        options = {} if fname in flattened else {"widget": fo.widget or hints.get("widget") or default_widget(props[fname])}
        for key in ("help", "placeholder"):
            if val := getattr(fo, key) or hints.get(key):
                options[key] = val
        control["options"] = options
        if fname in shown_when and not show_hidden:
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
                                   ("hidden", True if fo.hidden and not show_hidden else None)) if v is not None}
        nc["options"] = nopts
        if key in shown_when and not show_hidden:
            nc["rule"] = _show_rule(shown_when[key])
        nested.setdefault(path[0], []).append(nc)
    if show_hidden:
        # Every rendered nested property needs a Control so mapField can index its dotted key.
        for fname, control in controls.items():
            node = (schema.get("properties") or {}).get(fname)
            if not isinstance(node, dict) or node.get("type") != "object":
                continue
            seen = {c.get("scope") for c in nested.get(fname, [])}
            for child in (node.get("properties") or {}):
                scope = f"#/properties/{fname}/properties/{child}"
                if scope not in seen:
                    nested.setdefault(fname, []).append({"type": "Control", "scope": scope, "options": {}})
    for top, elements in nested.items():
        controls[top]["options"]["detail"] = {"type": "VerticalLayout", "elements": elements}

    elements = _layout_elements(overlay, controls)
    return ResolvedForm(model=model, schema_=schema,
                        uischema={"type": "VerticalLayout", "elements": elements}, rules=overlay.rules)


def _show_rule(r: RuleSpec) -> dict:
    return {"effect": "SHOW", "condition": {"scope": _scope(r.level), "schema": r.schema()}}


def _layout_elements(overlay: FormOverlay, controls: dict[str, dict]) -> list[dict]:
    """Controls (visible ones, in order) -> flat list, or HorizontalLayout rows when a layout is set.
    Dotted rows lay out a nested object/branch and are skipped here."""
    top = [row for row in overlay.layout or [] if not _row_scope(row)]
    if not top:
        return list(controls.values())
    rows = [(r.columns, [n for n in r.fields if n in controls]) for r in top]
    listed = {n for r in top for n in r.fields}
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
