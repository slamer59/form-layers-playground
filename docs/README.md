# Form Layers playground — documentation

One Pydantic model, one overlay format, three UI libraries. This directory explains how the
pieces fit, why each exists, and where to change them.

| Document | Covers |
|---|---|
| [architecture.md](architecture.md) | Layers, transport, the resolve pipeline, derived Pydantic models, versions/cache, the DB seam |
| [overlays.md](overlays.md) | Overlay YAML, tighten-only rules, dotted keys, nested-field limits and the alternatives |
| [ui.md](ui.md) | The renderer contract, three renderers, widget hints, discriminators, catalogue-driven editor, accessibility |
| [operations.md](operations.md) | Dev servers, checks, fixtures, pre-commit hook, troubleshooting |

## What this repo is

A playground for **server-owned forms**:

- `backend/` — Pydantic models (Layer 0), a widget registry (Layer 1), YAML overlays (Layer 2+),
  a resolver that derives both a validation model and a UI spec from the same merged overlay,
  and a thin FastAPI adapter.
- `frontend/` — the same `{schema, uischema}` rendered by TanStack Form, JSON Forms and RJSF,
  an overlay editor with a live inspector, shadcn-based widget demos, and a stepper.

The server is the source of truth for validation; the browser is a schema interpreter plus the
UX that a schema cannot describe (interaction, layout, accessibility, editing).

## Quickstart

```bash
bun install                 # repo root (concurrently); frontend deps live in frontend/
bun run dev                 # API :8000 + web :5173
bun run test                # pytest + vitest
bun run fixtures            # regenerate fixtures/*.json from the backend
bun run a11y                # axe scan of every page (needs dev servers)
```

Routes: `/show-case-form/{tanstack|rjsf|jsonforms}`, `/widgets/{slug}`,
`/f/{form}/{client}`, `/stepper/{side|top}`.

## Invariants

- No OpenAPI/GraphQL type generation anywhere in our code: the contract is
  `{schema, uischema, rjsf?, version}` and `[{path, message}]` errors.
- An overlay may only **tighten** what the Pydantic model allows.
- The frozen contract lives in [CONTRACT.md](../CONTRACT.md); this directory is the long form.
