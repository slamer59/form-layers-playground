import pytest

from app.forms.forms import FORMS
from app.forms.layers import FormOverlay, check_overlay, resolve

URL = "/api/forms/address/acme/validate"


def post(client, address, name="Ada"):
    return client.post(URL, json={"values": {"name": name, "address": address}}).json()["errors"]


FR = {"country": "FR", "street": "1 rue X", "postal_code": "75001", "city": "Paris"}
US = {"country": "US", "street": "1 Main", "city": "Austin", "state": "TX", "zip": "78701-1234"}


def test_registered_and_resolves_without_crash(store):
    assert "address" in FORMS
    rf = store.resolve("address", "acme")
    assert "oneOf" in rf.schema_["properties"]["address"]
    assert rf.schema_["properties"]["address"]["discriminator"]["propertyName"] == "country"
    assert check_overlay(FORMS["address"], FormOverlay()) == []
    assert resolve(FORMS["address"], FormOverlay()).uischema["elements"]


def test_valid_per_country(client):
    assert post(client, FR) == []
    assert post(client, US) == []
    jp = {"country": "JP", "prefecture": "Tokyo", "city": "Shibuya", "street": "1-1", "postal_code": "150-0002"}
    assert post(client, jp) == []
    de = {"country": "DE", "street": "Str 1", "postal_code": "10115", "city": "Berlin"}
    assert post(client, de) == []


def test_us_zip_on_fr_address_rejected_with_branch_path(client):
    errs = post(client, {**FR, "postal_code": "78701-1234"})
    assert [e["path"] for e in errs] == [["address", "postal_code"]]


def test_us_branch_fields_on_fr_are_missing(client):
    errs = post(client, {"country": "FR", "street": "x", "city": "y", "zip": "78701"})
    assert ["address", "postal_code"] in [e["path"] for e in errs]


def test_wrong_state_and_zip(client):
    paths = [e["path"] for e in post(client, {**US, "state": "ZZ", "zip": "1"})]
    assert ["address", "state"] in paths and ["address", "zip"] in paths


def test_unknown_country_and_missing_address(client):
    assert post(client, {"country": "XX"})[0]["path"] == ["address"]
    r = client.post(URL, json={"values": {"name": "A"}}).json()["errors"]
    assert r[0]["path"] == ["address"]


def test_branch_hints_in_schema(store):
    defs = store.resolve("address", "acme").schema_["$defs"]
    fr = defs["FrAddress"]
    assert fr["x-ui"]["layout"][0] == {"columns": 2, "fields": ["postal_code", "city"]}
    assert fr["properties"]["postal_code"]["pattern"] == r"^\d{5}$"
    assert defs["UsAddress"]["properties"]["state"]["enum"]


def test_acme_overlay_row(client):
    ui = client.get("/api/forms/address/acme/spec").json()["uischema"]
    assert ui["elements"][0]["type"] == "HorizontalLayout"
    assert [c["scope"] for c in ui["elements"][0]["elements"]] == [
        "#/properties/name", "#/properties/address"]
