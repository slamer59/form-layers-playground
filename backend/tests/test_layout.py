import pytest

from app.forms.forms import Registration
from app.forms.layers import FormOverlay, check_overlay, merge, resolve

LAYOUT = {
    "layout": [
        {"columns": 2, "fields": ["name", "email"]},
        {"columns": 3, "fields": ["age", "has_allergies", "comment"]},
        {"columns": 1, "fields": ["allergies"]},
    ],
    "fields": {"age": {"span": 2}},
}


def ov(d):
    return FormOverlay.model_validate(d)


def scopes(el):
    return [c["scope"].rsplit("/", 1)[-1] for c in el["elements"]]


def test_no_layout_is_flat_vertical():
    ui = resolve(Registration, FormOverlay()).uischema
    assert ui["type"] == "VerticalLayout"
    assert all(e["type"] == "Control" for e in ui["elements"])


def test_layout_emits_horizontal_rows():
    ui = resolve(Registration, ov(LAYOUT)).uischema
    rows = ui["elements"]
    assert [r["type"] for r in rows] == ["HorizontalLayout"] * 3
    assert scopes(rows[0]) == ["name", "email"]
    assert rows[0]["options"] == {"columns": 2, "spans": [1, 1]}
    assert rows[1]["options"] == {"columns": 3, "spans": [2, 1, 1]}
    assert rows[2]["options"] == {"columns": 1, "spans": [1]}
    assert all(c["type"] == "Control" for r in rows for c in r["elements"])


def test_unlisted_fields_appended_one_per_row():
    d = {"layout": [{"columns": 2, "fields": ["name", "email"]}]}
    rows = resolve(Registration, ov(d)).uischema["elements"]
    assert scopes(rows[0]) == ["name", "email"]
    rest = [scopes(r) for r in rows[1:]]
    assert rest == [["age"], ["has_allergies"], ["allergies"], ["comment"]]
    assert all(r["options"]["columns"] == 1 for r in rows[1:])


def test_hidden_field_skipped_and_empty_row_dropped():
    d = {"layout": [{"columns": 2, "fields": ["name", "comment"]},
                    {"columns": 2, "fields": ["email"]}],
         "fields": {"comment": {"hidden": True}, "email": {"hidden": True}}}
    rows = resolve(Registration, ov(d)).uischema["elements"]
    assert scopes(rows[0]) == ["name"]
    assert all("email" not in scopes(r) and "comment" not in scopes(r) for r in rows)


def test_span_capped_to_columns_at_render():
    d = {"layout": [{"columns": 2, "fields": ["name", "email"]}], "fields": {"name": {"span": 2}}}
    assert resolve(Registration, ov(d)).uischema["elements"][0]["options"]["spans"] == [2, 1]


@pytest.mark.parametrize("d,frag", [
    ({"layout": [{"columns": 2, "fields": ["nope"]}]}, "unknown field"),
    ({"layout": [{"columns": 2, "fields": ["name"]}, {"columns": 1, "fields": ["name"]}]}, "two rows"),
    ({"layout": [{"columns": 2, "fields": ["name", "name"]}]}, "two rows"),
    ({"layout": [{"columns": 2, "fields": ["name"]}], "fields": {"name": {"span": 3}}}, "span"),
])
def test_check_overlay_layout(d, frag):
    errs = check_overlay(Registration, ov(d))
    assert any(frag in e for e in errs), errs


def test_hidden_in_row_is_not_an_error():
    d = {"layout": [{"columns": 2, "fields": ["comment", "name"]}], "fields": {"comment": {"hidden": True}}}
    assert check_overlay(Registration, ov(d)) == []


@pytest.mark.parametrize("cols", [0, 5])
def test_columns_range(cols):
    with pytest.raises(ValueError):
        ov({"layout": [{"columns": cols, "fields": ["name"]}]})


def test_client_layout_replaces_product_layout():
    product = ov({"layout": [{"columns": 2, "fields": ["name", "email"]}]})
    client = ov({"layout": [{"columns": 1, "fields": ["age"]}]})
    assert merge(product, client).layout[0].fields == ["age"]
    assert len(merge(product, ov({"fields": {"age": {"span": 1}}})).layout) == 1


def test_acme_registration_layout_in_api(client):
    ui = client.get("/api/forms/registration/acme/spec").json()["uischema"]
    assert ui["elements"][0]["type"] == "HorizontalLayout"
    rj = client.get("/api/forms/registration/acme/spec").json()["rjsf"]["uiSchema"]
    assert rj["ui:layout"][0] == {"columns": 2, "fields": ["name", "email"], "spans": [1, 1]}
    assert rj["ui:order"][:2] == ["name", "email"]
