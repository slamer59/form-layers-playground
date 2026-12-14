# Contract (transport-agnostic: REST and GraphQL adapters both satisfy it)

Server → UI, per (form, client):  `{ schema, uischema, rjsf, version }`
- `schema`  : JSON Schema 2020-12 from Pydantic `model_json_schema()` (after `resolve()`).
- `uischema`: JSON Forms-style `{type:"VerticalLayout", elements:[{type:"Control", scope:"#/properties/x", label?, options:{widget,help?,placeholder?,detail?}, rule?:{effect:"SHOW", condition:{scope:"#", schema}}}]}`. Nested overlays put their Controls in `options.detail` (`{type:"VerticalLayout", elements:[...]}`).
- Validation errors: `[{ path: string[], message: string }]`.

Renderer props (every renderer): `{ schema, uischema, value, onChange, errors }`.
API client interface (frontend/src/lib/api.ts): getSpec(form,client), listForms(), getTypes(), getFields(form),
getCodeSchema(form), validate(form,client,values), getOverlay(client,form), saveOverlay(client,form,overlay).
Two implementations satisfy `Api` (frontend/src/lib/api.types.ts): `api.rest.ts` (`/api`, FastAPI `:8000`) and
`api.graphql.ts` (`/graphql`, Strawberry `:8001`). `api.ts` dispatches at call time; the sidebar switch stores the
choice in `localStorage` (`form-layers.transport`) and reloads. The GraphQL adapter normalises lists and
snake_case (`defaultWidget` → `default_widget`) back to the REST shapes, so callers and renderers stay untouched.
Sample specs: `fixtures/<form>.<client>.json` (regenerate with `bun run fixtures`).

## Layout (overlay format, added after the first version)
Overlay YAML (per client, per form):
    layout:                       # rows top to bottom; a client layout REPLACES the product one whole
      - {columns: 2, fields: [name, email]}      # columns 1..4
      - {columns: 3, fields: [age, has_allergies, comment]}
    fields:
      age: {span: 2}              # width in cells, 1..columns of its row (check_overlay refuses wider)
Nested objects/unions use the SAME `layout` list with dotted fields; a row has one scope (all fields
top-level, or all sharing one parent). Per-field spans come from `fields: {"address.cedex": {span: 2}}`.
`resolve()` filters dotted rows per branch (dropping fields the branch lacks and emptied rows, appending
unlisted branch fields one per row) and writes them into that branch's `x-ui.layout`, which every renderer
reads; top-level rows drive the top-level uischema. A layer replaces the whole layout. Resolved uischema with a layout is
`VerticalLayout > HorizontalLayout{options:{columns, spans}} > Control`; without a layout it is the flat
`VerticalLayout` described above. Rows collapse to one column under 561px in every renderer.
Discriminated unions: the model hints `x-ui.layout` per branch; overlays reach nested fields with dotted keys (`address.cedex`), shared by every branch declaring the field. `order` stays top-level; layout rows may be dotted.

## Backends (same core, two transports)

Both adapters use the same framework-free core (`forms/store.py`, `forms/layers.py`, `forms/catalog.py`,
`forms/exporters.py`) and answer the same operations:

- REST: `backend/app/adapter_fastapi.py` + `adapter_catalog.py`, prefix `/api`, port `:8000`.
- GraphQL: `backend/app/adapter_graphql.py`, single endpoint `/graphql` (GraphiQL on GET), port `:8001`
  (`bun run dev:graphql`). Overlays are typed (`OverlayInput`/`Overlay`), catalogues are typed lists,
  JSON Schema/uischema/rjsf stay `JSON` scalars; an unknown form is a GraphQL error.

## Catalogue endpoints (the Python side publishes the choices)
GET /api/types                  every type: default_widget, widgets, overlay properties, status editable|limited
GET /api/forms/{form}/fields    same per field of one form, with code limits, choices, required in code

## Pre-commit hook

`.githooks/pre-commit` (POSIX sh, executable) gates commits on the fast local checks. It resolves the repo
root from its own location, so it can be invoked from any subdirectory, and runs:

1. `cd frontend && bunx tsc -b` — type build (no vite).
2. `cd frontend && bunx vitest run` — frontend unit tests.
3. `cd backend && uv run pytest -q` — backend tests.

It prints a banner per step, stops at the first failure with a `FAILED: <step>` line and exits non-zero.
No network, no dev servers: `bun run a11y` is NOT part of it.

Enable once per clone (hooks are not cloned/activated automatically):

    git config core.hooksPath .githooks

Emergency bypass for a single commit:

    git commit --no-verify

CI (`bun run test`, `bun run build`) remains the source of truth; the hook is a fast local mirror of it.

## Accessibility

`cd frontend && bun run a11y` (or `bun run a11y` at the root) scans every page in Chromium with axe-core (colour contrast included), plain, in edit mode, and in edit mode with a field selected. It needs the dev servers up (`bun run dev`); `BASE_URL` overrides `http://localhost:5173`; `--json` prints a machine-readable summary on stdout. Exit code 1 on any serious/critical violation. It is not part of `bun run test` because it needs running servers. `bunx vitest run src/a11y` checks each renderer with vitest-axe (no servers needed).

## Documentation

Long form, kept next to the code: `docs/README.md` (index), `docs/architecture.md` (layers, resolve pipeline, derived models, DB seam), `docs/overlays.md` (format, nested keys, limits and alternatives), `docs/ui.md` (renderers, discriminators, editor flow, accessibility), `docs/operations.md` (commands, hook, fixtures, troubleshooting).
