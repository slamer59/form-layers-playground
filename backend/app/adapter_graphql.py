"""Thin Strawberry adapter. The ONLY module importing strawberry; the core stays framework-free.

Same operations as adapter_fastapi.py, exposed as one GraphQL endpoint:
    query    forms, spec, codeSchema, types, fields, overlay
    mutation validate, saveOverlay
"""
from __future__ import annotations

import enum
from typing import Any

import strawberry
from graphql import GraphQLError
from pydantic import ValidationError
from strawberry.scalars import JSON

from .forms.catalog import field_capabilities, nested_field_capabilities, type_catalog
from .forms.exporters import to_rjsf
from .forms.forms import FORMS
from .forms.layers import FormOverlay, validation_errors
from .forms.store import OverlayStore, UnknownForm


# --------------------------------------------------------------------------- #
# Enums
# --------------------------------------------------------------------------- #
@strawberry.enum
class CapabilityStatus(enum.Enum):
    editable = "editable"
    limited = "limited"


@strawberry.enum
class ConditionOp(enum.Enum):
    eq = "eq"
    any_of = strawberry.enum_value("in", name="in")
    filled = "filled"


# --------------------------------------------------------------------------- #
# Output types
# --------------------------------------------------------------------------- #
@strawberry.type
class FormsInfo:
    forms: list[str]
    clients: list[str]


@strawberry.type
class Spec:
    schema: JSON
    uischema: JSON
    rjsf: JSON
    version: int


@strawberry.type
class TypeCapability:
    id: str
    python: str
    json: str
    kind: str | None
    default_widget: str | None
    widgets: list[str]
    overlay: list[str]
    status: CapabilityStatus
    note: str


@strawberry.type
class FieldCapability:
    name: str
    type: str
    title: str | None
    required: bool
    status: CapabilityStatus
    widgets: list[str]
    default_widget: str | None
    overlay: list[str]
    limits: JSON
    choices: JSON | None
    note: str
    path: str | None = None
    parent: str | None = None
    branch: str | None = None


@strawberry.type
class FormError:
    path: list[str]
    message: str


@strawberry.type
class OverlayField:
    name: str
    label: str | None = None
    help: str | None = None
    placeholder: str | None = None
    widget: str | None = None
    hidden: bool | None = None
    span: int | None = None
    required: bool | None = None
    choices: JSON | None = None
    min: float | None = None
    max: float | None = None


@strawberry.type
class Condition:
    field: str
    op: ConditionOp
    value: JSON | None = None


@strawberry.type
class Rule:
    when: list[Condition]
    show: list[str]
    require: list[str]


@strawberry.type
class LayoutRow:
    columns: int
    fields: list[str]


@strawberry.type
class Overlay:
    fields: list[OverlayField]
    order: list[str] | None = None
    layout: list[LayoutRow] | None = None
    rules: list[Rule] = strawberry.field(default_factory=list)


@strawberry.type
class SaveResult:
    version: int | None = None
    errors: list[str] = strawberry.field(default_factory=list)


# --------------------------------------------------------------------------- #
# Input types (same shape as FormOverlay; maps become name-keyed lists)
# --------------------------------------------------------------------------- #
@strawberry.input
class OverlayFieldInput:
    name: str
    label: str | None = None
    help: str | None = None
    placeholder: str | None = None
    widget: str | None = None
    hidden: bool | None = None
    span: int | None = None
    required: bool | None = None
    choices: JSON | None = None
    min: float | None = None
    max: float | None = None


@strawberry.input
class ConditionInput:
    field: str
    op: ConditionOp = ConditionOp.eq
    value: JSON | None = None


@strawberry.input
class RuleInput:
    when: list[ConditionInput]
    show: list[str] | None = None
    require: list[str] | None = None


@strawberry.input
class LayoutRowInput:
    columns: int = 1
    fields: list[str] | None = None


@strawberry.input
class OverlayInput:
    fields: list[OverlayFieldInput] | None = None
    order: list[str] | None = None
    layout: list[LayoutRowInput] | None = None
    rules: list[RuleInput] | None = None


# --------------------------------------------------------------------------- #
# dict/FormOverlay <-> GraphQL types
# --------------------------------------------------------------------------- #
def _type_capability(entry: dict[str, Any]) -> TypeCapability:
    return TypeCapability(
        id=entry["id"], python=entry["python"], json=entry["json"], kind=entry["kind"],
        default_widget=entry["default_widget"], widgets=entry["widgets"],
        overlay=entry["overlay"], status=CapabilityStatus(entry["status"]), note=entry["note"],
    )


def _field_capability(name: str, entry: dict[str, Any]) -> FieldCapability:
    return FieldCapability(
        name=name, type=entry["type"], title=entry["title"], required=entry["required"],
        status=CapabilityStatus(entry["status"]), widgets=entry["widgets"],
        default_widget=entry["default_widget"], overlay=entry["overlay"],
        limits=entry["limits"], choices=entry["choices"], note=entry["note"],
        path=entry.get("path"), parent=entry.get("parent"), branch=entry.get("branch"),
    )


def _overlay_out(ov: FormOverlay) -> Overlay:
    return Overlay(
        fields=[OverlayField(name=name, **fo.model_dump()) for name, fo in ov.fields.items()],
        order=ov.order,
        layout=None if ov.layout is None else [LayoutRow(columns=r.columns, fields=r.fields) for r in ov.layout],
        rules=[
            Rule(
                when=[Condition(field=c.field, op=ConditionOp(c.op), value=c.value) for c in r.when],
                show=r.show, require=r.require,
            )
            for r in ov.rules
        ],
    )


def _field_in(f: OverlayFieldInput) -> dict[str, Any]:
    return {k: v for k, v in {
        "label": f.label, "help": f.help, "placeholder": f.placeholder,
        "widget": f.widget, "hidden": f.hidden, "span": f.span,
        "required": f.required, "choices": f.choices, "min": f.min, "max": f.max,
    }.items() if v is not None}


def _overlay_in(data: OverlayInput) -> FormOverlay:
    raw: dict[str, Any] = {}
    if data.fields is not None:
        raw["fields"] = {f.name: _field_in(f) for f in data.fields}
    if data.order is not None:
        raw["order"] = data.order
    if data.layout is not None:
        raw["layout"] = [{"columns": r.columns, "fields": r.fields or []} for r in data.layout]
    if data.rules is not None:
        raw["rules"] = [
            {
                "when": [
                    {"field": c.field, "op": c.op.value,
                     **({"value": c.value} if c.value is not None else {})}
                    for c in r.when
                ],
                "show": r.show or [],
                "require": r.require or [],
            }
            for r in data.rules
        ]
    return FormOverlay.model_validate(raw)


# --------------------------------------------------------------------------- #
# Schema
# --------------------------------------------------------------------------- #
def build_schema(store: OverlayStore) -> strawberry.Schema:
    def resolved(form: str, client: str, show_hidden: bool = False):
        try:
            return store.resolve(form, client, show_hidden=show_hidden)
        except UnknownForm:
            raise GraphQLError(f"unknown form {form!r}") from None

    @strawberry.type
    class Query:
        @strawberry.field
        def forms(self) -> FormsInfo:
            return FormsInfo(forms=store.forms(), clients=store.clients())

        @strawberry.field
        def spec(self, form: str, client: str, show_hidden: bool = False) -> Spec:
            """`showHidden` keeps overlay-hidden fields in the uischema (the edit-mode form)."""
            rf = resolved(form, client, show_hidden)
            return Spec(schema=rf.schema_, uischema=rf.uischema,
                        rjsf=to_rjsf(rf, show_hidden=show_hidden),
                        version=store.version(client, form))

        @strawberry.field
        def code_schema(self, form: str) -> JSON:
            """The Pydantic model's own schema, before any overlay (what overlays may only tighten)."""
            try:
                return store._model(form).model_json_schema()
            except UnknownForm:
                raise GraphQLError(f"unknown form {form!r}") from None

        @strawberry.field
        def types(self) -> list[TypeCapability]:
            """Every type, its default widget, the alternatives and the overlay properties it accepts."""
            return [_type_capability(entry) for entry in type_catalog()]

        @strawberry.field
        def fields(self, form: str) -> list[FieldCapability]:
            """The same answer per field of one form, with the code-level limits overlays may only tighten."""
            if form not in FORMS:
                raise GraphQLError(f"unknown form {form!r}")
            model = FORMS[form]
            merged = {**field_capabilities(model), **nested_field_capabilities(model)}
            return [_field_capability(name, entry) for name, entry in merged.items()]

        @strawberry.field
        def overlay(self, client: str, form: str) -> Overlay:
            try:
                return _overlay_out(store.get_overlay(client, form))
            except UnknownForm:
                raise GraphQLError(f"unknown form {form!r}") from None

    @strawberry.type
    class Mutation:
        @strawberry.mutation
        def validate(self, form: str, client: str, values: JSON) -> list[FormError]:
            rf = resolved(form, client)
            try:
                rf.model.model_validate(values)
            except ValidationError as e:
                return [FormError(path=err["path"], message=err["message"])
                        for err in validation_errors(e, values)]
            return []

        @strawberry.mutation
        def save_overlay(self, client: str, form: str, overlay: OverlayInput) -> SaveResult:
            try:
                errors = store.save_overlay(client, form, _overlay_in(overlay))
            except UnknownForm:
                raise GraphQLError(f"unknown form {form!r}") from None
            if errors:
                return SaveResult(errors=errors)
            return SaveResult(version=store.version(client, form))

    return strawberry.Schema(query=Query, mutation=Mutation)
