"""Layer-0 Pydantic models (developers, in code). Framework-free.

`nasty` is deliberately hostile to the overlay machinery. check_overlay/resolve
in layers.py only understand FLAT fields (string/number/bool/enum/enum[]/date).
For nested objects ($ref/$defs), discriminated unions (oneOf), list[Model],
dict[str, int] and recursive models, the schema passes through untouched, so:
  - a widget can't be validated against them (kind_of falls back to "string"),
  - `choices` / `min` / `max` on their inner fields are not addressable,
  - `required: true` on an Optional $ref field only strips the null branch,
  - overlays can't re-label or hide nested properties (only top-level ones),
  - show/require rules only look at top-level values.
"""
from __future__ import annotations

from datetime import date
from enum import Enum
from typing import Annotated, Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field


def ui(**hints):
    return {"x-ui": hints}


Allergen = Literal["gluten", "peanuts", "lactose", "shellfish", "eggs", "soy"]


class Registration(BaseModel):
    name: str = Field(min_length=1, title="Name")
    email: str | None = Field(None, json_schema_extra=ui(placeholder="you@company.com"))
    age: int = Field(ge=0, le=120)
    has_allergies: bool = Field(False, title="I have allergies")
    allergies: list[Allergen] = Field(default_factory=list, title="Which ones?")
    comment: str | None = Field(None, json_schema_extra=ui(widget="textarea"))


class Feedback(BaseModel):
    rating: int = Field(ge=1, le=5, title="Rating")
    topic: Literal["bug", "idea", "praise", "other"] = Field("other", title="Topic")
    message: str = Field("", max_length=500, json_schema_extra=ui(widget="textarea"))
    contact_me: bool = Field(False, title="Contact me about this")
    email: str | None = Field(None, json_schema_extra=ui(placeholder="you@company.com"))


# ---- nasty ---------------------------------------------------------------- #
class Address(BaseModel):
    street: str = Field(min_length=1)
    zip: str = Field(pattern=r"^\d{5}$")


class Color(str, Enum):
    red = "red"
    green = "green"
    blue = "blue"


class Card(BaseModel):
    kind: Literal["card"] = "card"
    number: str = Field(min_length=12, max_length=19)


class Iban(BaseModel):
    kind: Literal["iban"] = "iban"
    iban: str = Field(min_length=15, max_length=34)


class Cash(BaseModel):
    kind: Literal["cash"] = "cash"


Payment = Annotated[Union[Card, Iban, Cash], Field(discriminator="kind")]


class Item(BaseModel):
    sku: str
    qty: int = Field(1, ge=1, le=99)


class TreeNode(BaseModel):
    label: str
    children: list[TreeNode] = []


class Nasty(BaseModel):
    title: str = Field(min_length=3, max_length=40)
    address: Address
    billing_address: Optional[Address] = None
    payment: Payment
    items: list[Item] = Field(default_factory=list)
    tags: list[Literal["a", "b", "c", "d"]] = Field(default_factory=list)
    scores: dict[str, int] = Field(default_factory=dict)
    color: Color = Color.red
    mode: Literal["fast", "slow"] = "fast"
    quantity: int = Field(1, ge=1, le=10)
    code: str = Field("", pattern=r"^[A-Z]*$", max_length=8)
    has_notes: bool = False
    notes: str | None = Field(None, json_schema_extra=ui(widget="textarea"))
    tree: TreeNode = Field(default_factory=lambda: TreeNode(label="root"))


# ---- showcase: one field per widget the registry knows ---------------------- #
class Showcase(BaseModel):
    """Every widget of the registry (layers.WIDGETS) once, with its default UI.
    Titles name the widget so each renderer's output can be compared side by side."""

    input_text: str = Field("", title="Input (text)", json_schema_extra=ui(placeholder="Type here"))
    input_number: int = Field(42, title="Input (number)")
    textarea: str = Field("", title="Textarea", json_schema_extra=ui(widget="textarea"))
    password: str = Field("", title="Password", json_schema_extra=ui(widget="password"))
    slider: int = Field(30, ge=0, le=100, title="Slider", json_schema_extra=ui(widget="slider"))
    checkbox: bool = Field(False, title="Checkbox")
    switch: bool = Field(True, title="Switch", json_schema_extra=ui(widget="switch"))
    radio: Literal["small", "medium", "large"] = Field("medium", title="Radio group")
    select: Literal["fr", "de", "es", "it", "nl", "pt"] = Field("fr", title="Select")
    combobox: Literal["python", "typescript", "rust", "go", "zig"] = Field(
        "python", title="Combobox", json_schema_extra=ui(widget="combobox")
    )
    checkboxes: list[Literal["red", "green", "blue"]] = Field(default_factory=list, title="Checkboxes")
    multiselect: list[Literal["red", "green", "blue", "yellow", "black"]] = Field(
        default_factory=list, title="Multi-select", json_schema_extra=ui(widget="multiselect")
    )
    date_: date | None = Field(None, title="Date")


# ---- address: a REAL discriminated union ------------------------------------ #
# `address.country` picks the model; the server validates the selected branch only, so a US
# zip on a FR address is an error at ["address", "postal_code"] (the union tag Pydantic puts
# in `loc` is stripped by layers.validation_errors).
#
# Layout of a branch is a Layer-0 hint on the model itself (`x-ui.layout`, same row format as
# FormOverlay.layout; per-field `span` in the field's x-ui). What stays OUT OF REACH of the
# overlay machinery (layers.py only walks TOP-LEVEL fields): overlays can't relabel, hide,
# require, re-widget or re-lay-out the inner fields (street, postal_code, ...), rules can't
# test them, and `address` itself only gets a label/help/hidden/span. check_overlay and
# resolve() pass the oneOf schema through untouched (like `payment` in `nasty`).
def _branch(title: str, rows: list[dict]) -> ConfigDict:
    return ConfigDict(title=title, json_schema_extra={"x-ui": {"layout": rows}})


class FrAddress(BaseModel):
    model_config = _branch("France", [{"columns": 2, "fields": ["postal_code", "city"]}])
    country: Literal["FR"] = Field("FR", title="Country")
    street: str = Field(min_length=1, title="Street", json_schema_extra=ui(placeholder="12 rue de Rivoli"))
    postal_code: str = Field(pattern=r"^\d{5}$", title="Postal code", json_schema_extra=ui(placeholder="75001", span=1))
    city: str = Field(min_length=1, title="City")


class DeAddress(BaseModel):
    model_config = _branch("Germany", [{"columns": 3, "fields": ["postal_code", "city"]}])
    country: Literal["DE"] = Field("DE", title="Country")
    street: str = Field(min_length=1, title="Street and number")
    postal_code: str = Field(pattern=r"^\d{5}$", title="Postleitzahl", json_schema_extra=ui(placeholder="10115"))
    city: str = Field(min_length=1, title="City", json_schema_extra=ui(span=2))


UsState = Literal["CA", "NY", "TX", "WA", "FL", "IL"]


class UsAddress(BaseModel):
    model_config = _branch("United States", [{"columns": 2, "fields": ["city", "state"]},
                                             {"columns": 2, "fields": ["zip"]}])
    country: Literal["US"] = Field("US", title="Country")
    street: str = Field(min_length=1, title="Street address")
    city: str = Field(min_length=1, title="City")
    state: UsState = Field(title="State", json_schema_extra=ui(widget="select"))
    zip: str = Field(pattern=r"^\d{5}(-\d{4})?$", title="ZIP code", json_schema_extra=ui(placeholder="78701 or 78701-1234"))


Prefecture = Literal["Tokyo", "Osaka", "Kyoto", "Hokkaido", "Fukuoka", "Aichi"]


class JpAddress(BaseModel):
    model_config = _branch("Japan", [{"columns": 2, "fields": ["postal_code", "prefecture"]},
                                     {"columns": 2, "fields": ["city", "street"]}])
    country: Literal["JP"] = Field("JP", title="Country")
    prefecture: Prefecture = Field(title="Prefecture", json_schema_extra=ui(widget="select"))
    city: str = Field(min_length=1, title="City")
    street: str = Field(min_length=1, title="Street")
    postal_code: str = Field(pattern=r"^\d{3}-\d{4}$", title="Postal code", json_schema_extra=ui(placeholder="150-0002"))


AnyAddress = Annotated[Union[FrAddress, DeAddress, UsAddress, JpAddress], Field(discriminator="country")]


class AddressBook(BaseModel):
    name: str = Field(min_length=1, title="Name")
    # widget=select: the country is picked in a Select, only that country's sub-form shows
    address: AnyAddress = Field(title="Address", json_schema_extra=ui(widget="select"))


FORMS: dict[str, type[BaseModel]] = {
    "showcase": Showcase,
    "registration": Registration,
    "feedback": Feedback,
    "nasty": Nasty,
    "address": AddressBook,
}
