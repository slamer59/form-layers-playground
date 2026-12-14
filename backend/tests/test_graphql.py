import pytest
from starlette.testclient import TestClient

from app.main_graphql import create_app


@pytest.fixture
def client(overlays_dir):
    return TestClient(create_app(overlays_dir))


def gql(client, query, variables=None):
    r = client.post("/graphql", json={"query": query, "variables": variables})
    assert r.status_code == 200
    body = r.json()
    assert "errors" not in body, body
    return body["data"]


def test_forms_and_spec(client):
    data = gql(client, "{ forms { forms clients } }")["forms"]
    assert {"registration", "feedback", "nasty"} <= set(data["forms"])
    assert {"acme", "globex"} <= set(data["clients"])

    spec = gql(client, """
        query($form: String!, $client: String!) {
          spec(form: $form, client: $client) { schema uischema rjsf version }
        }""", {"form": "registration", "client": "acme"})["spec"]
    assert set(spec) == {"schema", "uischema", "rjsf", "version"}
    assert spec["version"] == 1
    assert spec["schema"]["properties"]["age"]["minimum"] == 18


def test_unknown_form_is_a_graphql_error(client):
    r = client.post("/graphql", json={"query": '{ spec(form: "nope", client: "acme") { version } }'})
    assert r.status_code == 200 and r.json()["errors"]
    assert "unknown form" in r.json()["errors"][0]["message"]


def test_validate_and_save_overlay(client):
    query = """
        mutation($form: String!, $client: String!, $values: JSON!) {
          validate(form: $form, client: $client, values: $values) { path message }
        }"""
    errors = gql(client, query, {"form": "registration", "client": "acme",
                                 "values": {"name": "Ada", "age": 16, "has_allergies": True,
                                            "allergies": ["eggs"]}})["validate"]
    paths = [e["path"] for e in errors]
    assert ["age"] in paths and ["email"] in paths
    assert all(isinstance(e["message"], str) for e in errors)

    ok = gql(client, query, {"form": "registration", "client": "acme",
                             "values": {"name": "A", "email": "a@b.c", "age": 20}})["validate"]
    assert ok == []

    saved = gql(client, """
        mutation($overlay: OverlayInput!) {
          saveOverlay(client: "acme", form: "registration", overlay: $overlay) { version errors }
        }""", {"overlay": {"fields": [{"name": "age", "min": 21}]}})["saveOverlay"]
    assert saved == {"version": 2, "errors": []}

    spec = gql(client, '{ spec(form: "registration", client: "acme") { version schema } }')["spec"]
    assert spec["version"] == 2 and spec["schema"]["properties"]["age"]["minimum"] == 21

    after = gql(client, query, {"form": "registration", "client": "acme",
                                "values": {"name": "A", "email": "a@b.c", "age": 20}})["validate"]
    assert after


def test_save_overlay_rejects_broken(client):
    saved = gql(client, """
        mutation($overlay: OverlayInput!) {
          saveOverlay(client: "acme", form: "registration", overlay: $overlay) { version errors }
        }""", {"overlay": {"fields": [
            {"name": "age", "max": 200, "widget": "switch"},
            {"name": "emial", "label": "x"},
        ]}})["saveOverlay"]
    assert saved["version"] is None and len(saved["errors"]) == 3
    assert gql(client, '{ spec(form: "registration", client: "acme") { version } }')["spec"]["version"] == 1


def test_overlay_round_trip(client):
    ov = gql(client, '{ overlay(client: "acme", form: "registration") { fields { name label min } order layout { columns fields } } }')["overlay"]
    age = next(f for f in ov["fields"] if f["name"] == "age")
    assert age["min"] == 18
    assert ov["layout"][0] == {"columns": 2, "fields": ["name", "email"]}


def test_overlay_rules_and_layout_round_trip(client):
    mutation = """
        mutation($overlay: OverlayInput!) {
          saveOverlay(client: "acme", form: "registration", overlay: $overlay) { version errors }
        }"""
    overlay = {
        "fields": [{"name": "comment", "widget": "textarea", "help": "h"}],
        "order": ["name", "comment"],
        "layout": [{"columns": 2, "fields": ["name", "comment"]}],
        "rules": [{"when": [{"field": "has_allergies", "op": "eq", "value": True}],
                   "show": ["allergies"], "require": ["allergies"]}],
    }
    assert gql(client, mutation, {"overlay": overlay})["saveOverlay"] == {"version": 2, "errors": []}

    got = gql(client, """
        { overlay(client: "acme", form: "registration") {
            order layout { columns fields }
            rules { when { field op value } show require } } }""")["overlay"]
    assert got["order"] == ["name", "comment"]
    assert got["layout"] == [{"columns": 2, "fields": ["name", "comment"]}]
    assert got["rules"] == [{"when": [{"field": "has_allergies", "op": "eq", "value": True}],
                             "show": ["allergies"], "require": ["allergies"]}]


def test_code_schema_is_the_untightened_model(client):
    s = gql(client, '{ codeSchema(form: "registration") }')["codeSchema"]
    assert s["properties"]["age"]["minimum"] == 0 and "age" in s["required"]


def test_types_and_fields(client):
    types = gql(client, "{ types { id kind defaultWidget widgets status overlay } }")["types"]
    by_id = {t["id"]: t for t in types}
    assert by_id["int"]["kind"] == "integer" and by_id["int"]["status"] == "editable"
    assert by_id["union"]["status"] == "limited"

    fields = gql(client, '{ fields(form: "registration") { name type required defaultWidget limits } }')["fields"]
    by_name = {f["name"]: f for f in fields}
    assert by_name["age"]["required"] is True
    assert by_name["age"]["limits"] == {"minimum": 0, "maximum": 120}


def test_nested_fields_carry_paths(client):
    fields = gql(client, '{ fields(form: "address") { name path parent branch } }')["fields"]
    nested = next(f for f in fields if f["path"] == "address.postal_code")
    assert nested["name"].startswith("address.")
    assert nested["parent"] == "address"
    assert nested["branch"] in {"FR", "DE", "US", "JP"}


def test_show_hidden(client):
    spec = gql(client, '{ spec(form: "registration", client: "acme", showHidden: true) { uischema } }')
    assert spec["spec"]["uischema"]["elements"]


def test_cors(client):
    r = client.post("/graphql", json={"query": "{ forms { forms } }"},
                    headers={"Origin": "http://localhost:5173"})
    assert r.headers["access-control-allow-origin"] == "http://localhost:5173"
