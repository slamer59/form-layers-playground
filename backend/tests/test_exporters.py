from app.forms.exporters import to_rjsf


def test_registration_acme(store):
    r = to_rjsf(store.resolve("registration", "acme"))
    sch, ui = r["schema"], r["uiSchema"]
    assert "comment" not in sch["properties"]                      # hidden dropped
    assert ui["age"]["ui:widget"] == "range"
    assert ui["allergies"]["ui:widget"] == "select"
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
