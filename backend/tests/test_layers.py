import pytest
import yaml
from pydantic import ValidationError

from app.forms.forms import Nasty, Registration
from app.forms.layers import FormOverlay, check_overlay, merge, resolve

BROKEN = FormOverlay.model_validate(yaml.safe_load("""
fields:
  name:  {required: false, hidden: true}
  age:   {max: 200, widget: switch}
  emial: {label: typo}
  allergies: {choices: [chocolate]}
"""))

SAMPLE = {"name": "Ada", "age": 16, "has_allergies": True, "allergies": ["eggs"]}


def test_broken_overlay_has_six_errors():
    errs = check_overlay(Registration, BROKEN)
    assert len(errs) == 6, errs
    with pytest.raises(ValueError):
        resolve(Registration, BROKEN)


def test_acme_rejects(store):
    m = store.resolve("registration", "acme").model
    with pytest.raises(ValidationError) as e:
        m.model_validate(SAMPLE)
    locs = {x["loc"] for x in e.value.errors()}
    assert ("age",) in locs and ("email",) in locs and ("allergies", 0) in locs
    ok = {"name": "Ada", "email": "a@acme.com", "age": 30, "has_allergies": False,
          "allergies": ["gluten"]}
    assert store.resolve("registration", "acme").model.model_validate(ok)


def test_globex_accepts(store):
    assert store.resolve("registration", "globex").model.model_validate(SAMPLE)


def test_hidden_rule_field_resets_to_default(store):
    m = store.resolve("registration", "acme").model
    out = m.model_validate({"name": "Ada", "email": "a@acme.com", "age": 30,
                            "has_allergies": False, "allergies": ["gluten"]})
    assert out.allergies == []


def test_conditional_require(store):
    m = store.resolve("registration", "globex").model
    with pytest.raises(ValidationError, match="Required"):
        m.model_validate({"name": "A", "age": 20, "has_allergies": True})


@pytest.mark.parametrize("ov", [
    {"age": {"min": -5}}, {"age": {"max": 999}}, {"name": {"required": False}},
    {"allergies": {"choices": ["chocolate"]}},
])
def test_tighten_only(ov):
    assert check_overlay(Registration, FormOverlay.model_validate({"fields": ov}))


def test_later_overlay_wins():
    a = FormOverlay.model_validate({"fields": {"age": {"min": 10, "label": "A"}}})
    b = FormOverlay.model_validate({"fields": {"age": {"min": 20}}})
    f = merge(a, b).fields["age"]
    assert (f.min, f.label) == (20, "A")


def test_nasty_schema_passes_through(store):
    rf = store.resolve("nasty", "acme")
    s = rf.schema_
    assert "$defs" in s and {"Address", "TreeNode", "Card"} <= set(s["$defs"])
    assert "oneOf" in s["properties"]["payment"]
    assert s["properties"]["tree"]["$ref"].endswith("TreeNode")
    assert s["properties"]["scores"]["additionalProperties"] == {"type": "integer"}
    good = {"title": "abc", "address": {"street": "x", "zip": "12345"},
            "payment": {"kind": "cash"}, "tree": {"label": "r", "children": [{"label": "c"}]}}
    assert rf.model.model_validate(good)
    with pytest.raises(ValidationError):
        rf.model.model_validate({**good, "quantity": 6})   # acme max 5
    with pytest.raises(ValidationError):
        rf.model.model_validate({**good, "payment": {"kind": "bitcoin"}})
    assert Nasty.model_validate({**good, "quantity": 6})
