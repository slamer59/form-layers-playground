"""Nested dependencies: Pydantic-real validators in the address branches, dotted overlay/rule paths,
the nested uischema/RJSF output and the nested field catalogue."""
from typing import Literal

import pytest
from pydantic import BaseModel, Field, ValidationError

from app.forms.catalog import nested_field_capabilities
from app.forms.exporters import to_rjsf
from app.forms.forms import FORMS, AddressBook
from app.forms.layers import FormOverlay, check_overlay, merge, resolve, validation_errors

FR = {"country": "FR", "street": "1 rue X", "postal_code": "75001", "city": "Paris"}
US = {"country": "US", "street": "1 Main", "city": "Austin", "state": "TX", "zip": "78701"}
JP = {"country": "JP", "prefecture": "Tokyo", "city": "Shibuya", "street": "1-1", "postal_code": "150-0002"}
DE = {"country": "DE", "street": "Str 1", "postal_code": "10115", "city": "Berlin"}


def paths(model, values):
    try:
        model.model_validate(values)
    except ValidationError as e:
        return [x["path"] for x in validation_errors(e, values)]
    return []


def book(address, **extra):
    return {"name": "Ada", "address": address, **extra}


# ---- 1. the models enforce their own dependencies (no overlay needed) ---------------------- #
@pytest.mark.parametrize("addr,expected", [
    ({**FR, "has_cedex": True}, [["address", "cedex"]]),
    ({**US, "apartment": True}, [["address", "unit"]]),
    ({**JP, "building": True}, [["address", "building_name"]]),
    ({k: v for k, v in US.items() if k != "state"}, [["address", "state"]]),
])
def test_branch_dependencies_reject_with_nested_path(addr, expected):
    assert paths(AddressBook, book(addr)) == expected


@pytest.mark.parametrize("addr", [
    {**FR, "has_cedex": True, "cedex": "CEDEX 09"}, FR, DE, {**US, "apartment": True, "unit": "4B"},
    {**JP, "building": True, "building_name": "Hikari"},
])
def test_branch_dependencies_accept(addr):
    assert paths(AddressBook, book(addr)) == []


def test_unticked_flag_drops_the_dependent_value():
    out = AddressBook.model_validate(book({**FR, "has_cedex": False, "cedex": "CEDEX 09"}))
    assert out.address.cedex is None
    out = AddressBook.model_validate(book({**US, "apartment": False, "unit": "4B"}))
    assert out.address.unit is None


def test_ship_to_other_requires_and_validates_a_nested_union():
    assert paths(AddressBook, book(FR, ship_to_other=True)) == [["billing_address"]]
    assert paths(AddressBook, book(FR, ship_to_other=True, billing_address=US)) == []
    bad = {**FR, "postal_code": "78701-1234"}
    assert paths(AddressBook, book(FR, ship_to_other=True, billing_address=bad)) == [["billing_address", "postal_code"]]
    jp = {**JP, "building": True}
    assert paths(AddressBook, book(FR, ship_to_other=True, billing_address=jp)) == [["billing_address", "building_name"]]


def test_unticked_ship_to_other_drops_billing_address():
    out = AddressBook.model_validate(book(FR, ship_to_other=False, billing_address=US))
    assert out.billing_address is None


# ---- 2. dotted paths in overlays and rules --------------------------------------------------- #
def ov(**kw):
    return FormOverlay.model_validate(kw)


def test_check_overlay_accepts_nested_paths():
    good = ov(fields={"address.cedex": {"label": "CEDEX"}, "address.postal_code": {"placeholder": "x"},
                      "billing_address.state": {"choices": ["CA", "NY"]}},
              rules=[{"when": [{"field": "address.has_cedex", "value": True}],
                      "show": ["address.cedex"], "require": ["address.cedex"]},
                     {"when": [{"field": "ship_to_other", "value": True}],
                      "show": ["billing_address", "billing_address.city"]}])
    assert check_overlay(AddressBook, good) == []


@pytest.mark.parametrize("bad", [
    {"fields": {"address.nope": {"label": "x"}}},
    {"fields": {"name.x": {"label": "x"}}},                       # scalar has no children
    {"fields": {"address.postal_code": {"required": False}}},     # required in code
    {"fields": {"address.state": {"choices": ["CA", "ZZ"]}}},     # looser than code
    {"fields": {"address.state": {"widget": "slider"}}},          # widget can't render enum
    {"fields": {"address.street": {"hidden": True}}},             # required fields can't be hidden
    {"fields": {"address.has_cedex": {"widget": "select"}}},
    {"order": ["address.cedex"]},                                 # order/layout stay top-level
    {"rules": [{"when": [{"field": "address.nope", "value": 1}], "show": ["name"]}]},
    {"rules": [{"when": [{"field": "address.has_cedex", "value": True}], "show": ["billing_address.city"]}]},
    {"rules": [{"when": [{"field": "address.has_cedex", "value": True}, {"field": "ship_to_other", "value": True}],
                "show": ["address.cedex"]}]},                     # conditions on two object levels
])
def test_check_overlay_rejects(bad):
    assert check_overlay(AddressBook, FormOverlay.model_validate(bad)), bad


def test_tighten_only_applies_to_nested_constraints():
    tight = resolve(AddressBook, ov(fields={"address.state": {"choices": ["CA", "NY"]},
                                            "billing_address.city": {"required": True}}), "t")
    assert paths(tight.model, book({**US, "state": "TX"})) == [["address", "state"]]
    assert paths(tight.model, book({**US, "state": "NY"})) == []
    # an optional-in-code field made required: billing city is required already, cedex is not
    req = resolve(AddressBook, ov(fields={"address.cedex": {"required": True}}), "r")
    assert ["address", "cedex"] in paths(req.model, book(FR))
    assert paths(req.model, book(DE)) == []              # DE does not declare cedex


class Box(BaseModel):
    kind: Literal["a", "b", "c"] = "a"
    note: str | None = None
    tags: list[str] = []


class Outer(BaseModel):
    box: Box = Field(default_factory=Box)
    extra: Box | None = None


def test_overlay_rule_on_nested_fields_is_enforced_with_nested_paths():
    form = resolve(Outer, ov(rules=[{"when": [{"field": "box.kind", "value": "b"}], "require": ["box.note", "box.tags"]}]), "r")
    assert paths(form.model, {"box": {"kind": "b"}}) == [["box", "note"], ["box", "tags"]]
    assert paths(form.model, {"box": {"kind": "a"}}) == []
    assert paths(form.model, {"box": {"kind": "b", "note": "x", "tags": ["t"]}}) == []
    # a rule on an absent optional object has nothing to test
    other = resolve(Outer, ov(rules=[{"when": [{"field": "extra.kind", "value": "b"}], "require": ["extra.note"]}]), "r")
    assert paths(other.model, {}) == []
    assert paths(other.model, {"extra": {"kind": "b"}}) == [["extra", "note"]]


def test_overlay_rule_hides_and_drops_nested_values():
    form = resolve(Outer, ov(rules=[{"when": [{"field": "box.kind", "value": "b"}], "show": ["box.note"]}]), "r")
    assert form.model.model_validate({"box": {"kind": "a", "note": "x"}}).box.note is None
    assert form.model.model_validate({"box": {"kind": "b", "note": "x"}}).box.note == "x"


def test_nested_tightening_on_a_plain_nested_model():
    form = resolve(Outer, ov(fields={"box.note": {"required": True}, "extra.kind": {"choices": ["a", "b"]}}), "r")
    assert paths(form.model, {"box": {}}) == [["box", "note"]]
    assert paths(form.model, {"box": {"note": "x"}, "extra": {"kind": "c", "note": "x"}}) == [["extra", "kind"]]


def test_merge_keeps_dotted_keys_and_later_wins():
    a = ov(fields={"address.cedex": {"label": "A", "help": "h"}})
    b = ov(fields={"address.cedex": {"label": "B"}})
    f = merge(a, b).fields["address.cedex"]
    assert (f.label, f.help) == ("B", "h")


# ---- UI spec: JSON Forms-style uischema, JSON Schema, RJSF ------------------------------------ #
RULES = [
    {"when": [{"field": "address.has_cedex", "value": True}], "show": ["address.cedex"], "require": ["address.cedex"]},
    {"when": [{"field": "ship_to_other", "value": True}], "show": ["billing_address"], "require": ["billing_address"]},
]
FIELDS = {"address.cedex": {"label": "CEDEX code", "placeholder": "CEDEX 09"},
          "address.street": {"help": "Number and street"}}


@pytest.fixture
def spec():
    return resolve(AddressBook, ov(fields=FIELDS, rules=RULES), "n")


def controls(ui):
    return {c["scope"]: c for c in _walk(ui)}


def _walk(el):
    if el["type"] == "Control":
        yield el
        yield from _walk({"type": "VerticalLayout", "elements": el.get("options", {}).get("detail", {}).get("elements", [])})
    for child in el.get("elements", []):
        yield from _walk(child)


def test_uischema_nested_controls_live_in_the_parent_control_detail(spec):
    top = {c["scope"]: c for c in spec.uischema["elements"]}
    address = top["#/properties/address"]
    detail = address["options"]["detail"]["elements"]
    by_scope = {c["scope"]: c for c in detail}
    cedex = by_scope["#/properties/address/properties/cedex"]
    assert cedex["label"] == "CEDEX code" and cedex["options"]["placeholder"] == "CEDEX 09"
    assert cedex["rule"] == {"effect": "SHOW", "condition": {
        "scope": "#/properties/address",
        "schema": {"properties": {"has_cedex": {"const": True}}, "required": ["has_cedex"]}}}
    assert by_scope["#/properties/address/properties/street"]["options"]["help"] == "Number and street"
    # billing_address shows when ship_to_other is ticked
    billing = top["#/properties/billing_address"]
    assert billing["rule"]["condition"]["scope"] == "#"
    assert "detail" not in billing.get("options", {})


def test_schema_requires_nested_fields_under_a_nested_condition(spec):
    conds = spec.schema_["allOf"]
    nested = next(c for c in conds if "address" in c["then"].get("properties", {}))
    assert nested["then"]["properties"]["address"]["required"] == ["cedex"]
    assert nested["if"]["properties"]["address"]["properties"]["has_cedex"] == {"const": True}
    assert nested["if"]["properties"]["address"]["type"] == "object"


def test_rjsf_moves_nested_show_fields_into_if_then_inside_the_branches(spec):
    out = to_rjsf(spec)
    address = out["schema"]["properties"]["address"]
    fr = next(b for b in address["oneOf"] if b["properties"]["country"]["const"] == "FR")
    de = next(b for b in address["oneOf"] if b["properties"]["country"]["const"] == "DE")
    assert "cedex" not in fr["properties"] and "cedex" not in fr.get("required", [])
    cond = fr["allOf"][0]
    assert cond["if"]["properties"]["has_cedex"] == {"const": True}
    assert "cedex" in cond["then"]["properties"] and cond["then"]["required"] == ["cedex"]
    assert "allOf" not in de
    ui = out["uiSchema"]["address"]
    assert ui["cedex"]["ui:title"] == "CEDEX code" and ui["cedex"]["ui:placeholder"] == "CEDEX 09"
    # billing_address has no nested rules here: it keeps its shared $ref branches
    then = next(c["then"] for c in out["schema"]["allOf"] if "billing_address" in c["then"].get("properties", {}))
    assert all("$ref" in b for b in then["properties"]["billing_address"]["oneOf"])


def test_code_schema_is_unchanged_without_nested_tightening(store):
    defs = store.resolve("address", "acme").schema_["$defs"]
    assert "FrAddress" in defs and "cedex" in defs["FrAddress"]["properties"]


# ---- product + acme overlays ship the example ------------------------------------------------- #
URL = "/api/forms/address/acme/validate"


def post(client, values):
    return [e["path"] for e in client.post(URL, json={"values": values}).json()["errors"]]


def test_shipped_overlays_enforce_the_dependencies(client):
    assert post(client, book({**FR, "has_cedex": True})) == [["address", "cedex"]]
    assert post(client, book(FR, ship_to_other=True, billing_address={**DE, "postal_code": "1"})) == [
        ["billing_address", "postal_code"]]
    assert post(client, book(FR, ship_to_other=True)) == [["billing_address"]]
    assert post(client, book({**US, "apartment": True})) == [["address", "unit"]]


def test_shipped_spec_has_nested_controls(client):
    j = client.get("/api/forms/address/acme/spec").json()
    flat = {c["scope"]: c for c in _walk(j["uischema"])}
    assert flat["#/properties/address/properties/cedex"]["label"]
    assert flat["#/properties/address/properties/cedex"]["rule"]["effect"] == "SHOW"
    assert flat["#/properties/billing_address"]["rule"]["effect"] == "SHOW"
    assert flat["#/properties/billing_address/properties/unit"]["rule"]["condition"]["scope"] == "#/properties/billing_address"


# ---- catalogue: nested fields with dotted keys, one level per union branch ---------------------- #
def test_nested_catalogue_lists_branch_fields():
    caps = nested_field_capabilities(FORMS["address"])
    pc = caps["address.FR.postal_code"]
    assert pc["type"] == "str" and pc["required"] is True and pc["path"] == "address.postal_code"
    assert pc["branch"] == "FR" and pc["widgets"] == ["input", "textarea", "password", "input-otp", "input-group"]
    assert caps["address.US.state"]["type"] == "literal_large" and caps["address.US.state"]["choices"][0] == "CA"
    assert caps["address.US.state"]["default_widget"] == "select"
    assert caps["address.FR.cedex"]["required"] is False
    assert caps["address.FR.has_cedex"]["widgets"] == ["checkbox", "switch", "toggle"]
    assert "address.DE.cedex" not in caps and "billing_address.JP.building_name" in caps
    assert caps["address.FR.country"]["type"] == "str" and caps["address.FR.country"]["choices"] == ["FR"]


def test_nested_catalogue_plain_nested_model():
    caps = nested_field_capabilities(FORMS["nasty"])
    assert caps["address.zip"]["type"] == "str" and caps["address.zip"]["path"] == "address.zip"
    assert "branch" not in caps["address.zip"]
    assert caps["payment.card.number"]["branch"] == "card" and caps["payment.card.number"]["path"] == "payment.number"


def test_api_fields_includes_nested(client):
    f = client.get("/api/forms/address/fields").json()["fields"]
    assert f["name"]["type"] == "str" and f["address"]["type"] == "union"
    assert f["address.FR.postal_code"]["required"] is True
    assert f["billing_address.US.zip"]["limits"] == {}


# ---- 3. dotted layout rows: rows/columns/spans per object or union branch -------------------- #
LAYOUT = {
    "layout": [
        {"columns": 2, "fields": ["address.postal_code", "address.city"]},
        {"columns": 2, "fields": ["address.state", "address.zip"]},
        {"columns": 1, "fields": ["billing_address.street"]},
    ]
}


def branches(schema, name="address"):
    """country -> branch object the parent property's refs resolve to."""
    defs = schema["$defs"]
    out = {}
    for ref in schema["properties"][name]["oneOf"]:
        obj = defs[ref["$ref"].rsplit("/", 1)[-1]]
        out[obj["properties"]["country"]["const"]] = obj
    return out


def rows(*specs):
    return [{"columns": c, "fields": f} for c, f in specs]


def form_ov(d):
    return FormOverlay.model_validate(d)


def test_check_overlay_accepts_dotted_layout_rows():
    assert check_overlay(AddressBook, form_ov(LAYOUT)) == []


def test_check_overlay_rejects_nested_layouts_key():
    with pytest.raises(ValueError):
        FormOverlay.model_validate({"nested_layouts": {"address": [{"fields": ["city"]}]}})


@pytest.mark.parametrize("bad,frag", [
    # one row, one scope
    ({"layout": [{"columns": 2, "fields": ["name", "address.city"]}]}, "one scope"),
    ({"layout": [{"columns": 2, "fields": ["address.city", "billing_address.city"]}]}, "one scope"),
    # every key resolves, top-level or through a branch
    ({"layout": [{"fields": ["nope"]}]}, "unknown field"),
    ({"layout": [{"fields": ["address.nope"]}]}, "unknown field"),
    ({"layout": [{"fields": ["name.child"]}]}, "unknown field"),
    # no key twice in one scope; different scopes may reuse a leaf
    ({"layout": [{"fields": ["name"]}, {"fields": ["name"]}]}, "two rows"),
    ({"layout": [{"fields": ["name", "name"]}]}, "two rows"),
    ({"layout": [{"fields": ["address.city"]}, {"fields": ["address.city"]}]}, "two rows"),
    # span width
    ({"layout": [{"columns": 2, "fields": ["address.city"]}],
      "fields": {"address.city": {"span": 3}}}, "span"),
])
def test_check_overlay_rejects_bad_layout_rows(bad, frag):
    errs = check_overlay(AddressBook, form_ov(bad))
    assert any(frag in e for e in errs), errs


def test_same_leaf_in_different_scopes_is_allowed():
    good = form_ov({"layout": [
        {"columns": 2, "fields": ["address.city"]},
        {"columns": 2, "fields": ["billing_address.city"]},
    ]})
    assert check_overlay(AddressBook, good) == []


@pytest.mark.parametrize("cols", [0, 5])
def test_layout_columns_range(cols):
    with pytest.raises(ValueError):
        form_ov({"layout": [{"columns": cols, "fields": ["address.city"]}]})


def test_resolve_writes_each_scope_onto_its_branches():
    schema = resolve(AddressBook, form_ov(LAYOUT), "t").schema_
    delivery = branches(schema)
    assert delivery["FR"]["x-ui"]["layout"] == rows(
        (2, ["postal_code", "city"]), (1, ["country"]), (1, ["street"]),
        (1, ["has_cedex"]), (1, ["cedex"]))
    assert delivery["US"]["x-ui"]["layout"] == rows(
        (2, ["city"]), (2, ["state", "zip"]), (1, ["country"]), (1, ["street"]),
        (1, ["apartment"]), (1, ["unit"]))
    # the refs the renderers follow carry the layout (in $defs)
    for ref in schema["properties"]["address"]["oneOf"]:
        assert schema["$defs"][ref["$ref"].rsplit("/", 1)[-1]]["x-ui"]["layout"]
    billing = branches(schema, "billing_address")
    assert billing["FR"]["x-ui"]["layout"] == rows(
        (1, ["street"]), (1, ["country"]), (1, ["postal_code"]), (1, ["city"]),
        (1, ["has_cedex"]), (1, ["cedex"]))
    assert all(b["x-ui"]["layout"][0] == {"columns": 1, "fields": ["street"]} for b in billing.values())


def test_dotted_rows_empty_for_a_branch_are_dropped():
    overlay = form_ov({"layout": [
        {"columns": 2, "fields": ["address.state", "address.zip"]},
        {"columns": 2, "fields": ["address.city"]},
    ]})
    delivery = branches(resolve(AddressBook, overlay, "t").schema_)
    assert delivery["US"]["x-ui"]["layout"][:2] == rows((2, ["state", "zip"]), (2, ["city"]))
    # FR/DE/JP declare neither state nor zip: that row disappears, the city row stays
    for country in ("FR", "DE", "JP"):
        layout = delivery[country]["x-ui"]["layout"]
        assert layout[0] == {"columns": 2, "fields": ["city"]}
        assert {"columns": 2, "fields": ["state", "zip"]} not in layout


def test_branch_property_order_follows_the_rows():
    """Renderers walk properties in schema order; dotted rows must reorder them, or every
    renderer shows the branch in model order regardless of the layout."""
    overlay = form_ov({"layout": [
        {"columns": 2, "fields": ["address.has_cedex", "address.cedex"]},
        {"columns": 2, "fields": ["address.postal_code", "address.city"]},
    ]})
    delivery = branches(resolve(AddressBook, overlay, "o").schema_)
    assert list(delivery["FR"]["properties"])[:4] == ["has_cedex", "cedex", "postal_code", "city"]
    assert set(list(delivery["FR"]["properties"])[4:]) == {"country", "street"}


def test_dotted_rows_do_not_drive_the_top_level_uischema():
    overlay = form_ov({"layout": [
        {"columns": 2, "fields": ["name", "ship_to_other"]},
        {"columns": 2, "fields": ["address.city", "address.zip"]},
    ]})
    ui = resolve(AddressBook, overlay, "t").uischema
    scopes = [[c["scope"].rsplit("/", 1)[-1] for c in e["elements"]] for e in ui["elements"]]
    assert scopes == [["name", "ship_to_other"], ["address"], ["billing_address"]]
    assert ui["elements"][0]["options"] == {"columns": 2, "spans": [1, 1]}
    assert ui["elements"][1]["options"]["columns"] == 1


def test_dotted_layout_on_a_plain_nested_object():
    schema = resolve(FORMS["nasty"], form_ov({"layout": [
        {"columns": 2, "fields": ["address.street", "address.zip"]}]}), "n").schema_
    ref = schema["properties"]["address"]["$ref"]
    assert schema["$defs"][ref.rsplit("/", 1)[-1]]["x-ui"]["layout"] == rows((2, ["street", "zip"]))


def test_layout_scope_leaves_other_parents_untouched():
    schema = resolve(AddressBook, form_ov({"layout": [
        {"columns": 1, "fields": ["billing_address.street"]}]}), "b").schema_
    codes = {ref["$ref"] for ref in schema["properties"]["address"]["oneOf"]}
    assert codes == {"#/$defs/FrAddress", "#/$defs/DeAddress", "#/$defs/UsAddress", "#/$defs/JpAddress"}
    assert schema["$defs"]["DeAddress"]["x-ui"]["layout"] == rows((3, ["postal_code", "city"]))
    assert schema["$defs"]["UsAddress"]["x-ui"]["layout"] == rows((2, ["city", "state"]), (2, ["zip"]))


def test_dotted_layout_applies_overlay_span_to_branch_fields():
    overlay = form_ov({
        "fields": {"address.city": {"span": 2}},
        "layout": [{"columns": 3, "fields": ["address.city", "address.postal_code"]}],
    })
    delivery = branches(resolve(AddressBook, overlay, "s").schema_)
    for country, branch in delivery.items():
        assert branch["x-ui"]["layout"][0] == {
            "columns": 3, "fields": ["city", "postal_code"] if country != "US" else ["city"]}
        assert branch["properties"]["city"]["x-ui"]["span"] == 2


def test_merge_replaces_the_whole_layout():
    product = form_ov({"layout": [{"columns": 2, "fields": ["address.city"]}]})
    client = form_ov({"layout": [{"columns": 1, "fields": ["name"]}]})
    assert [r.model_dump() for r in merge(product, client).layout] == rows((1, ["name"]))
    assert [r.model_dump() for r in merge(product, form_ov({"fields": {"name": {"span": 1}}})).layout] == rows(
        (2, ["address.city"]))


def test_dotted_layout_survives_the_store_round_trip(store):
    assert store.save_overlay("acme", "address", form_ov(LAYOUT)) == []
    loaded = store.get_overlay("acme", "address")
    assert [r.model_dump() for r in loaded.layout] == rows(
        (2, ["address.postal_code", "address.city"]),
        (2, ["address.state", "address.zip"]),
        (1, ["billing_address.street"]))


# ---- edit mode: stacked real union branches, not a flattened object ------------------------- #
def test_show_hidden_keeps_the_union_and_flags_preview_branches():
    form = resolve(AddressBook, ov(fields=FIELDS, rules=RULES), "edit", show_hidden=True)
    flat = {c["scope"]: c for c in _walk(form.uischema)}
    address = flat["#/properties/address"]
    assert address["options"]["previewBranches"] is True
    # the union is intact: no merged object, no variant descriptions
    prop = form.schema_["properties"]["address"]
    assert prop["discriminator"]["propertyName"] == "country"
    assert [b["$ref"].rsplit("/", 1)[-1] for b in prop["oneOf"]] == [
        "FrAddress", "DeAddress", "UsAddress", "JpAddress"]
    assert "variants" not in str(form.schema_)
    assert "Every country variation" not in str(form.schema_)
    for name in ("FrAddress", "DeAddress", "UsAddress", "JpAddress"):
        assert form.schema_["$defs"][name]["x-ui"]["layout"]
        assert "variants" not in str(form.schema_["$defs"][name])
    # every branch field is indexed (mapField), and SHOW rules are omitted in edit mode
    for key in ("cedex", "state", "prefecture", "building_name"):
        assert f"#/properties/address/properties/{key}" in flat
        assert "rule" not in flat[f"#/properties/address/properties/{key}"]
    assert "rule" not in address


def test_show_hidden_still_keeps_overlay_hidden_controls():
    form = resolve(AddressBook, ov(fields={"ship_to_other": {"hidden": True}}), "edit", show_hidden=True)
    assert "#/properties/ship_to_other" in {c["scope"] for c in _walk(form.uischema)}
    plain = resolve(AddressBook, ov(fields={"ship_to_other": {"hidden": True}}), "plain")
    assert "#/properties/ship_to_other" not in {c["scope"] for c in _walk(plain.uischema)}


def test_to_rjsf_show_hidden_uses_the_branches_field():
    spec = resolve(AddressBook, ov(fields=FIELDS), "edit", show_hidden=True)
    out = to_rjsf(spec, show_hidden=True)
    assert out["uiSchema"]["address"]["ui:field"] == "branches"
    defs = out["schema"]["$defs"]
    assert defs["FrAddress"]["x-ui"]["layout"]
    assert defs["DeAddress"]["x-ui"]["layout"]
    assert "ui:field" not in to_rjsf(resolve(AddressBook, ov(), "plain"))["uiSchema"]["address"]
