# Architecture

## Layers

| Layer | Lives in | Owns | Editable by |
|---|---|---|---|
| 0 — code | `backend/app/forms/forms.py` | Pydantic models: types, constraints, `x-ui` hints, model validators | developers |
| 1 — widget registry | `backend/app/forms/layers.py` (`WIDGETS`) | which widgets may render which JSON kinds, default widget per kind | developers |
| 2 — product overlay | `backend/app/forms/overlays/product.yaml` | defaults for every client: rules, labels, layout | developers/product |
| 3 — client overlay | `backend/app/forms/overlays/<client>.yaml` | per-client labels, widgets, layout, tighter constraints | admins (editor UI / YAML / future DB) |

Every overlay uses the same Pydantic model, `FormOverlay` (`layers.py`), so YAML, a DB row and
the admin UI validate identically. `merge(product, client)` combines layers 2 and 3; client wins
per property, lists merge by path.

## Transport

Two adapters share the framework-free core; the operations match 1:1.

```mermaid
flowchart LR
  UI["React UI :5173<br/>lib/api.ts"] -->|"REST /api (proxy :8000)"| R["FastAPI adapter"]
  UI -->|"GraphQL /graphql (proxy :8001)"| G["Strawberry adapter"]
  R --> C["forms core<br/>store · layers · catalog · exporters"]
  G --> C
  C --> Y[("overlays/*.yaml")]
```

| Operation | REST `:8000` | GraphQL `:8001` |
|---|---|---|
| forms + clients | `GET /api/forms` | `forms { forms clients }` |
| spec | `GET /api/forms/{form}/{client}/spec` (+`?show_hidden=true`) | `spec(form, client, showHidden)` |
| code schema | `GET /api/forms/{form}/code-schema` | `codeSchema(form)` |
| validate | `POST /api/forms/{form}/{client}/validate` | `validate(form, client, values)` |
| get / save overlay | `GET`/`PUT /api/overlays/{client}/{form}` | `overlay(client, form)` / `saveOverlay(...)` |
| catalogues | `GET /api/types`, `GET /api/forms/{form}/fields` | `types`, `fields(form)` |

The UI picks a transport at runtime (`localStorage["form-layers.transport"]`, sidebar switch) and
`lib/api.ts` normalises both to one `Api` interface. In GraphQL, overlays and catalogues are typed;
`schema`/`uischema`/`rjsf` stay `JSON` scalars; a refused save is `{version: null, errors}` where
REST answers `422` with `detail`.

REST routes:
```
GET  /api/forms                              {forms, clients}
GET  /api/forms/{form}/{client}/spec         {schema, uischema, rjsf, version}
GET  /api/forms/{form}/{client}/spec?show_hidden=true
                                             edit mode: hidden controls stay, SHOW rules are omitted
GET  /api/forms/{form}/code-schema           the untouched Pydantic schema (tighten-only baseline)
POST /api/forms/{form}/{client}/validate     {values} -> {errors: [{path, message}]}
GET  /api/overlays/{client}/{form}           FormOverlay (exclude_none)
PUT  /api/overlays/{client}/{form}           FormOverlay -> {version} | 422 [reasons]
GET  /api/types                              type catalogue
GET  /api/forms/{form}/fields                per-field + nested catalogue
```

- `schema` is JSON Schema 2020-12 from the **derived** Pydantic model.
- `uischema` is our JSON Forms-style tree: `VerticalLayout`/`HorizontalLayout` -> `Control`s with
  `scope`, `label?`, `options{widget, help?, placeholder?, hidden?, detail?}`, optional
  `rule{effect:"SHOW"|"HIDE", condition{scope, schema}}`.
- `rjsf` is a pre-processed `{schema, uiSchema}` for RJSF (union tag hidden, rules moved into
  `allOf/if-then`, `ui:order`, `ui:layout`, widget names from `exporters.RJSF_WIDGETS`).
- `version` starts at 1 and increments on every successful overlay save.

## Resolve pipeline

```mermaid
flowchart LR
  A[product.yaml] --> M[merge]
  B["client.yaml"] --> M
  M --> C[check_overlay]
  C -->|errors| X[422 reasons]
  C -->|ok| D["_derive: create_model(base, overlay)"]
  D --> E[rules model validator]
  E --> F["model_json_schema()"]
  F --> S[schema]
  D --> U[build uischema]
  U --> T[uischema]
  F --> R[to_rjsf]
  T --> R
  R --> RJ[rjsf]
  D --> V["model_validate(values)"]
  V --> ERR["validation_errors"]
```

`OverlayStore.resolve(form, client)` caches the `ResolvedForm` per `(form, client, version)` and
clears the cache on save. The same derived model produces the schema, the uischema and validates
payloads, so the form and the server cannot disagree about constraints.

## Derived Pydantic models

`_derive(base, entries, name)` deep-copies the Layer-0 model and rebuilds it with `create_model`:
labels become `title`, help becomes `description`, widget/placeholder go into `x-ui`, and
constraint changes replace the field type. Nested dotted keys produce per-branch derived models;
their `$defs` names look like `FrAddress__address` (a visible but harmless consequence).
`_rules_validator` adds the show/require semantics as an `after` model validator.

Two Pydantic layers therefore exist:

1. **Overlay config** — `FormOverlay`, parsed and validated on read and save.
2. **Derived validation model** — generated per resolve; owns schema generation and payload
   validation. Code models stay authoritative; overlays only narrow.

`model_json_schema()` never contains model-validator logic. Cross-field conditionals reach the
browser because `resolve()` emits `allOf/if-then` from the overlay rules; without such a rule the
server still enforces them through the Python validator.

Dotted layout rows are filtered per branch and written into the branch object's `x-ui.layout`.
Because every renderer walks `properties` in schema order, `resolve()` also **reorders each
branch's properties** to the row order (listed fields row by row, then unlisted ones one per row),
so the visual order matches the overlay instead of the model. `show_hidden=true` keeps overlay-hidden
controls, omits SHOW rules and marks union Controls with `options.previewBranches`, so edit mode
stacks every branch as its own real section (no merged attribute sheet, no selector).

## Validation errors

`validation_errors` flattens a `ValidationError` to `[{path, message}]`, strips Pydantic's union
tag segment (`loc`) and resolves derived-model names back to overlay paths. The client maps those
paths onto controls (and, for the stepper, onto steps).

## Storage and the DB seam

`OverlayStore` (`backend/app/forms/store.py`) is the only storage-aware code:

- `_read(name)` reads `overlays/<name>.yaml`; `save_overlay` rewrites the client file with
  `model_dump(exclude_none=True, exclude_defaults=True)`.
- `get_overlay`, `product_overlay`, `resolve`, `version` and the cache are storage-agnostic.
- `clients()` is derived from the YAML filenames.

A database implementation keeps the same object shape:

1. one row per `(client, form)` with `overlay JSONB` and `version int`; product defaults are a
   row with `client='product'`;
2. `get_overlay`/`product_overlay` parse JSONB with `FormOverlay.model_validate`;
3. `save_overlay` validates with `check_overlay`, stores the same `model_dump(...)` JSON, and
   increments `version` in the same transaction (optimistic concurrency on the version passed in);
4. `merge` and `resolve` are unchanged, and the cache key stays `(form, client, version)`.

Nothing in the renderers or in the derived-model pipeline knows where the overlay came from.

## Why the UI exists

JSON Schema describes data; it has no notion of focus order, keyboard interaction, a combobox
with search, an OTP paste, a date popover, a row/column grid, or where an error message goes.
The UI layers provide exactly those:

- renderer libraries interpret `{schema, uischema}` into controls;
- widget hints choose the control family;
- overlays choose layout and visibility;
- the editor UI writes overlays and shows the catalogue.

Three renderers are not required to run the product; they exist so the same spec can be compared
across TanStack Form, JSON Forms and RJSF, which is how spec gaps (for example nested
`options.detail` being ignored) are found.

See [ui.md](ui.md) for the renderer internals and [overlays.md](overlays.md) for the overlay format.
