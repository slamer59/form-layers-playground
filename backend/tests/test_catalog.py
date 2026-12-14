"""The Python side publishes the choices for EVERY type, derived from layers.WIDGETS (single source of truth)."""
from app.forms.catalog import field_capabilities, type_catalog
from app.forms.forms import FORMS
from app.forms.layers import WIDGETS


def by_id(entries):
    return {e["id"]: e for e in entries}


def test_every_registry_widget_is_offered_by_some_type():
    offered = {w for e in type_catalog() for w in e["widgets"]}
    assert offered == set(WIDGETS)


def test_every_type_entry_has_the_same_keys():
    for e in type_catalog():
        assert {"id", "python", "json", "default_widget", "widgets", "overlay", "status", "note"} <= set(e)
        assert e["status"] in {"editable", "limited"}
        if e["widgets"]:
            assert e["default_widget"] in e["widgets"]


def test_scalar_types_list_their_alternatives_and_overlay_properties():
    t = by_id(type_catalog())
    assert t["int"]["widgets"] == ["input", "slider", "input-group"] and t["int"]["default_widget"] == "input"
    assert {"min", "max", "widget"} <= set(t["int"]["overlay"])
    assert t["str"]["widgets"] == ["input", "textarea", "password", "input-otp", "input-group"] and "placeholder" in t["str"]["overlay"]
    assert t["bool"]["widgets"] == ["checkbox", "switch", "toggle"]
    assert t["literal_small"]["default_widget"] == "radio" and "choices" in t["literal_small"]["overlay"]
    assert t["literal_large"]["default_widget"] == "select"
    assert t["list_literal"]["widgets"] == ["checkboxes", "multiselect"]
    assert t["date"]["widgets"] == ["date"]


def test_structural_types_are_listed_as_limited():
    t = by_id(type_catalog())
    for tid in ("nested", "list_model", "union", "dict", "enum_class", "optional"):
        assert tid in t, tid
    for tid in ("nested", "list_model", "union", "dict", "enum_class"):
        assert t[tid]["status"] == "limited" and t[tid]["widgets"] == []
    assert t["optional"]["status"] == "editable"


def test_registration_field_capabilities():
    caps = field_capabilities(FORMS["registration"])
    age = caps["age"]
    assert age["type"] == "int" and age["required"] is True
    assert age["widgets"] == ["input", "slider", "input-group"] and age["default_widget"] == "input"
    assert age["limits"] == {"minimum": 0, "maximum": 120}
    assert caps["allergies"]["type"] == "list_literal" and "gluten" in caps["allergies"]["choices"]
    assert caps["comment"]["default_widget"] == "textarea"          # code-level x-ui hint wins
    assert caps["email"]["type"] == "str" and caps["email"]["required"] is False
    assert caps["has_allergies"]["widgets"] == ["checkbox", "switch", "toggle"]


def test_nasty_field_capabilities_classify_structures():
    caps = field_capabilities(FORMS["nasty"])
    assert caps["address"]["type"] == "nested" and caps["address"]["status"] == "limited"
    assert caps["billing_address"]["type"] == "nested"              # Optional[Model]
    assert caps["payment"]["type"] == "union"
    assert caps["items"]["type"] == "list_model"
    assert caps["scores"]["type"] == "dict"
    assert caps["color"]["type"] == "enum_class"
    assert caps["mode"]["type"] == "literal_small" and caps["mode"]["choices"] == ["fast", "slow"]
    assert caps["quantity"]["limits"] == {"minimum": 1, "maximum": 10}


def test_api_publishes_both(client):
    types = client.get("/api/types").json()["types"]
    assert {e["id"] for e in types} >= {"str", "int", "bool", "nested", "union"}
    fields = client.get("/api/forms/registration/fields").json()["fields"]
    assert fields["age"]["widgets"] == ["input", "slider", "input-group"]
    assert client.get("/api/forms/nope/fields").status_code == 404
