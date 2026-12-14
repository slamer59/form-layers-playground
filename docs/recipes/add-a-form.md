# Recipe: add a form

End-to-end walkthrough: a Pydantic model becomes a rendered form, validated by the same
model, served over both REST and GraphQL. Example used here: a `support` ticket form.

The pipeline itself is described in [`../architecture.md`](../architecture.md) (§Resolve pipeline,
§Derived Pydantic models). This page is the step-by-step recipe.

## 1. Write the Pydantic model

`backend/app/forms/forms.py` — code is Layer 0 and stays authoritative:

```python
TicketKind = Literal["bug", "billing", "other"]


class SupportTicket(BaseModel):
    subject: str = Field(min_length=3, max_length=80, title="Subject")
    kind: TicketKind = Field("other", title="Kind")
    details: str = Field("", max_length=2000, json_schema_extra=ui(widget="textarea"))
    urgent: bool = Field(False, title="Urgent")
    email: str | None = Field(None, json_schema_extra=ui(placeholder="you@company.com"))
```

- Constraints (`min_length`, `max_length`, `Literal`) are the limits overlays may only tighten.
- `title=...` is the default label.
- `ui(...)` puts presentation hints in the schema's `x-ui`; users can override them per client.
- Do not encode visibility or layout here; that is overlay data.

Register it:

```python
FORMS: dict[str, type[BaseModel]] = {
    ...
    "support": SupportTicket,
}
```

## 2. Add the product overlay (optional)

`backend/app/forms/overlays/product.yaml` — defaults for every client. Optional: if the form has no
`product.yaml` block, `merge()` treats it as an empty overlay and you get the plain model-derived
form. Use it for defaults shared by all clients; a single-client form can keep everything in the
client file.

```yaml
support:
  fields:
    details: {help: "What happened, and what did you expect?"}
  rules:
    - when: [{field: urgent, op: eq, value: true}]
      show: [email]
      require: [email]
```

`show` also makes the field visible only in the `then` branch; `require` adds it to the derived
model's `required`. Both are enforced server-side.

## 3. Add a client overlay (optional)

`backend/app/forms/overlays/acme.yaml` — client wins per field, lists merge by path:

```yaml
support:
  fields:
    subject: {label: "What is it about?"}
    kind: {widget: radio}
    details: {span: 2}
  layout:
    - {columns: 2, fields: [subject, kind]}
    - {columns: 2, fields: [details]}
```

Allowed `FieldOverlay` keys: `label`, `help`, `placeholder`, `widget`, `hidden`, `span`,
`required`, `choices`, `min`, `max`.

- `widget` must render the field's kind; the registry is `WIDGETS` in
  `backend/app/forms/layers.py` and is published by `GET /api/types`.
- `choices` must be a subset of the code enum; `min`/`max` must sit inside the code bounds.
- `span` is cells in its row (`columns` 1–4); it cannot exceed the row.
- `hidden` fields keep their default value and cannot be `required`.
- A layout row holds one scope: all top-level names, or dotted paths sharing a parent
  (`address.cedex`, `address.unit`). A client layout replaces the product layout, it does not merge.

Check the overlay before resolving:

```python
from app.forms.forms import SupportTicket
from app.forms.layers import FormOverlay, check_overlay

overlay = FormOverlay.model_validate({
    "fields": {"kind": {"choices": ["bug", "spam"]}}   # invalid on purpose
})
check_overlay(SupportTicket, overlay)   # -> ["kind: choices ['bug', 'spam'] not allowed by code"]
```

`resolve()` raises `ValueError` if `check_overlay` returns errors.

## 4. Resolve and inspect

```python
from app.forms.store import OverlayStore

store = OverlayStore()
rf = store.resolve("support", "acme")

rf.model.__name__                 # SupportTicket__acme
rf.schema_["properties"]["details"]  # title, maxLength, x-ui
rf.uischema                       # VerticalLayout > rows > Controls + rules
rf.model.model_validate({"subject": "Printer", "urgent": True})
# ValidationError: email is required when urgent is true
```

`resolve` merges product + client, derives the model with `create_model`, then builds the JSON
Schema, the uischema and the RJSF spec. It caches per `(form, client, version)`; saving an overlay
bumps the version and clears the cache.

## 5. Regenerate fixtures

```bash
bun run fixtures
```

Writes `fixtures/support.<client>.json` for every client (`{schema, uischema, rjsf}`).

> [!NOTE]
> Not required to run the form — the API serves the spec live. Generate and commit fixtures when
> the frontend tests/a11y suite should cover this form, or when the change alters fixtures that
> existing tests already import; otherwise those tests keep asserting the old spec.

Why commit them: the frontend renderer tests and the vitest a11y suite import these JSON files
directly, so CI and a fresh clone can test the UI without a running Python backend. They are
deterministic output; a diff therefore means a model, overlay or exporter changed. Commit only
when that change is intended — otherwise the diff is a signal that something moved by accident.
Do not hand-edit them; regeneration overwrites.

## 6. Add tests

`backend/tests/test_layers.py`:

```python
def test_support_urgent_requires_email(store):
    m = store.resolve("support", "acme").model
    with pytest.raises(ValidationError):
        m.model_validate({"subject": "Printer", "urgent": True})

    ok = {"subject": "Printer", "urgent": True, "email": "a@acme.com"}
    assert m.model_validate(ok)


def test_support_rejects_widening():
    bad = FormOverlay.model_validate({"fields": {"kind": {"choices": ["bug", "spam"]}}})
    assert check_overlay(SupportTicket, bad)
```

Then:

```bash
cd backend && uv run pytest -q
```

## 7. See it

```bash
bun run dev            # REST :8000 + web :5173
bun run dev:graphql    # GraphQL :8001, switch it from the sidebar
```

Open `/f/support/acme`. Switch `TanStack Form | RJSF | JSON Forms`; all three consume the same
`{schema, uischema}`. No adapter change is needed for either transport: both call the same
`store.resolve()` and `to_rjsf()`.

## Checklist

- [ ] Model in `forms.py`, registered in `FORMS`
- [ ] Product overlay (optional, shared defaults) and/or client overlay
- [ ] `check_overlay` clean; `resolve()` returns schema + uischema
- [ ] `bun run fixtures`
- [ ] Backend test for the rule and one refusal (tighten-only)
- [ ] `/f/support/acme` renders in all three renderers, REST and GraphQL

## Common failures

| Symptom | Cause |
|---|---|
| `ValueError` from `resolve()` | `check_overlay` errors: widened a constraint, unknown field, bad widget/choices, hidden+required |
| Field missing from the form | `hidden: true` in a layer, or its `SHOW` rule is false |
| Layout row rejected | mixed scopes in one row, or `span > columns` |
| Widget ignored | widget not registered for that JSON kind in `WIDGETS` |
| Server rejects a value the UI accepted | the derived Pydantic model is authoritative; fix the overlay, not the client |
