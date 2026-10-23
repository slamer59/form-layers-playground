# Contract (transport-agnostic; no OpenAPI/GraphQL types anywhere in our code)

Server → UI, per (form, client):  `{ schema, uischema, version }`
- `schema`  : JSON Schema 2020-12 from Pydantic `model_json_schema()` (after `resolve()`).
- `uischema`: JSON Forms-style `{type:"VerticalLayout", elements:[{type:"Control", scope:"#/properties/x", label?, options:{widget,help?,placeholder?}, rule?:{effect:"SHOW", condition:{scope:"#", schema}}}]}`.
- Validation errors: `[{ path: string[], message: string }]`.

Renderer props (every renderer): `{ schema, uischema, value, onChange, errors }`.
API client interface (frontend/src/lib/api.ts): getSpec(form,client), listForms(), validate(form,client,values), saveOverlay(client,form,overlay).
Sample specs: `fixtures/registration.{acme,globex}.json` (regenerate with the backend once it exists).

## Layout (overlay format, added after the first version)
Overlay YAML (per client, per form):
    layout:                       # rows top to bottom; a client layout REPLACES the product one whole
      - {columns: 2, fields: [name, email]}      # columns 1..4
      - {columns: 3, fields: [age, has_allergies, comment]}
    fields:
      age: {span: 2}              # width in cells, 1..columns of its row (check_overlay refuses wider)
Fields not listed land after, one per row. Resolved uischema with a layout is
`VerticalLayout > HorizontalLayout{options:{columns, spans}} > Control`; without a layout it is the flat
`VerticalLayout` described above. Rows collapse to one column under 561px in every renderer.
Discriminated unions: the model hints `x-ui.layout` per branch (overlays only reach top-level fields).

## Catalogue endpoints (the Python side publishes the choices)
GET /api/types                  every type: default_widget, widgets, overlay properties, status editable|limited
GET /api/forms/{form}/fields    same per field of one form, with code limits, choices, required in code
