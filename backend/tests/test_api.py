def test_list(client):
    j = client.get("/api/forms").json()
    assert {"registration", "feedback", "nasty"} <= set(j["forms"])
    assert {"acme", "globex"} <= set(j["clients"])


def test_spec(client):
    j = client.get("/api/forms/registration/acme/spec").json()
    assert set(j) == {"schema", "uischema", "rjsf", "version"}
    assert j["version"] == 1
    assert client.get("/api/forms/nope/acme/spec").status_code == 404


def test_validate(client):
    url = "/api/forms/registration/acme/validate"
    r = client.post(url, json={"values": {"name": "Ada", "age": 16, "has_allergies": True,
                                          "allergies": ["eggs"]}}).json()
    paths = [e["path"] for e in r["errors"]]
    assert ["age"] in paths and ["email"] in paths
    assert all(isinstance(e["message"], str) for e in r["errors"])
    ok = client.post(url, json={"values": {"name": "A", "email": "a@b.c", "age": 20}}).json()
    assert ok == {"errors": []}


def test_overlay_put_get_bumps_version(client):
    assert client.get("/api/overlays/acme/registration").json()["fields"]["age"]["min"] == 18
    new = {"fields": {"age": {"min": 21}}}
    r = client.put("/api/overlays/acme/registration", json=new)
    assert r.status_code == 200 and r.json()["version"] == 2
    spec = client.get("/api/forms/registration/acme/spec").json()
    assert spec["version"] == 2 and spec["schema"]["properties"]["age"]["minimum"] == 21
    v = client.post("/api/forms/registration/acme/validate",
                    json={"values": {"name": "A", "email": "a@b.c", "age": 20}}).json()
    assert v["errors"]


def test_overlay_put_rejects_broken(client):
    bad = {"fields": {"age": {"max": 200, "widget": "switch"}, "emial": {"label": "x"}}}
    r = client.put("/api/overlays/acme/registration", json=bad)
    assert r.status_code == 422 and len(r.json()["detail"]) == 3
    assert client.get("/api/forms/registration/acme/spec").json()["version"] == 1


def test_cors(client):
    r = client.get("/api/forms", headers={"Origin": "http://localhost:5173"})
    assert r.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_code_schema_is_the_untightened_model(client):
    s = client.get("/api/forms/registration/code-schema").json()
    assert s["properties"]["age"]["minimum"] == 0 and "age" in s["required"]
    assert client.get("/api/forms/nope/code-schema").status_code == 404


def test_showcase_has_one_field_per_registry_widget(client):
    from app.forms.layers import WIDGETS
    spec = client.get("/api/forms/showcase/globex/spec").json()
    used = {e["options"]["widget"] for e in spec["uischema"]["elements"]}
    assert used == set(WIDGETS)
