# Contract (transport-agnostic; no OpenAPI/GraphQL types anywhere in our code)

Server → UI, per (form, client):  `{ schema, uischema, version }`
- `schema`  : JSON Schema 2020-12 from Pydantic `model_json_schema()` (after `resolve()`).
- `uischema`: JSON Forms-style `{type:"VerticalLayout", elements:[{type:"Control", scope:"#/properties/x", label?, options:{widget,help?,placeholder?}, rule?:{effect:"SHOW", condition:{scope:"#", schema}}}]}`.
- Validation errors: `[{ path: string[], message: string }]`.

Renderer props (every renderer): `{ schema, uischema, value, onChange, errors }`.
API client interface (frontend/src/lib/api.ts): getSpec(form,client), listForms(), validate(form,client,values), saveOverlay(client,form,overlay).
Sample specs: `fixtures/registration.{acme,globex}.json` (regenerate with the backend once it exists).
