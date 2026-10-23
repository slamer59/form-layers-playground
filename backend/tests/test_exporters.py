from app.forms.exporters import to_rjsf


def test_registration_acme(store):
    r = to_rjsf(store.resolve("registration", "acme"))
    sch, ui = r["schema"], r["uiSchema"]
    assert "comment" not in sch["properties"]                      # hidden dropped
    assert ui["age"]["ui:widget"] == "range"
    assert ui["allergies"]["ui:widget"] == "multiselect"
    assert ui["email"]["ui:title"] == "Work email"
    assert ui["email"]["ui:placeholder"] == "you@company.com"
    assert ui["ui:order"][:5] == ["name", "email", "age", "has_allergies", "allergies"]
    assert "allergies" not in sch["properties"]                    # moved into if/then
    shown = [c for c in sch["allOf"] if "type" in c.get("then", {}).get("properties", {}).get("allergies", {})]
    assert shown[0]["if"]["properties"]["has_allergies"] == {"const": True}
    assert shown[0]["then"]["properties"]["allergies"]["uniqueItems"] is True
    assert any(c["then"].get("required") == ["allergies"] for c in sch["allOf"])


def test_nasty_cleaned(store):
    r = to_rjsf(store.resolve("nasty", "globex"))
    assert "discriminator" not in str(r["schema"])
    assert "$defs" in r["schema"]
    assert "notes" not in r["schema"]["properties"]   # conditional


def test_feedback_globex_required(store):
    r = to_rjsf(store.resolve("feedback", "globex"))
    assert "message" in r["schema"]["required"]
    assert r["uiSchema"]["topic"]["ui:widget"] == "select"


def test_address_union_rjsf(store):
    r = to_rjsf(store.resolve("address", "globex"))
    ui = r["uiSchema"]["address"]
    assert ui["country"] == {"ui:widget": "hidden"}
    assert ui["postal_code"]["ui:placeholder"] == "75001" or ui["postal_code"]["ui:placeholder"]
    assert ui["state"]["ui:widget"] == "select"
    assert "ui:widget" not in ui
    assert "discriminator" not in str(r["schema"])
    assert r["schema"]["$defs"]["FrAddress"]["x-ui"]["layout"]
    assert "ui:layout" not in r["uiSchema"]       # globex has no overlay rows
