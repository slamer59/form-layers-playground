# Operations

## Commands

| Command (repo root) | What it does |
|---|---|
| `bun run dev` | API `:8000` (`uv run fastapi dev`) + web `:5173` (`vite`) |
| `bun run dev:graphql` | GraphQL backend `:8001` (Strawberry); pick it with the sidebar "API backend" switch |
| `bun run test` | `cd backend && uv run pytest` then `cd frontend && bunx vitest run` |
| `bun run fixtures` | regenerates `fixtures/<form>.<client>.json` from the backend |
| `bun run a11y` | axe scan of every page (needs dev servers) |

Frontend-only: `bun run build` (`tsc -b && vite build`), `bunx vitest run <paths>`,
`bunx tsc -b`.

## DevTools

The app mounts **TanStack DevTools** in dev (`src/App.tsx`, guarded by `import.meta.env.DEV`) with a
**GraphQL Devtools** plugin panel (`src/devtools/GraphQLCallsPanel.tsx`). The devtools bubble opens a
tab with the call list on the left; the selected call shows editable **Query** and **Variables** on the
left and **Result** (plus **Errors** on failure) on the right, like GraphiQL. Every pane has a copy
icon; **Run** re-executes the call with the current query/variables (edits are per call, not persisted)
and records the new result in the log, and **curl** copies the selected call as a ready-to-paste
`curl` command. Also Clear and a GraphiQL link
(`http://localhost:8001/graphql`, start `bun run dev:graphql`). The feed is
`src/lib/graphql-devtools.ts`: a dev-only localStorage ring (50 entries, each text bounded) plus a
same-origin `BroadcastChannel`, so history survives opening the panel late. Production builds omit the
devtools.

## Tests and the pre-commit hook

`.githooks/pre-commit` runs, from the repo root and in this order:

1. `cd frontend && bunx tsc -b`
2. `cd frontend && bunx vitest run`
3. `cd backend && uv run pytest -q`

Enable it once per clone:

```bash
git config core.hooksPath .githooks
```

Bypass in an emergency with `git commit --no-verify`; CI remains authoritative. The hook is fast
(seconds) because it does not run `vite build` or the browser a11y scan. If you want the slow
checks enforced too, add them to a `pre-push` hook rather than `post-commit` — post-commit cannot
reject anything.

## Fixtures

`fixtures/*.json` are the exact `{schema, uischema, rjsf}` the API serves. Regenerate them after
any backend model, overlay or exporter change:

```bash
bun run fixtures
```

Frontend tests and the vitest a11y suite import them directly. They are generated files: do not
hand-edit. `fixtures/showcase.*` mirror the showcase model, including the address union.

## Editor test data

The editor saves to `backend/app/forms/overlays/<client>.yaml`. Playing with Edit mode leaves data
there. After committing intentional overlay edits, restore accidental ones with
`git checkout -- backend/app/forms/overlays/` **after** the commit, never by reverting someone
else's intentional change.

## Troubleshooting

- **422 on save** — the body is a list of human-readable reasons from `check_overlay` (widget not
  valid for the kind, looser constraint, empty choices, span wider than its row, rule across
  levels, unknown path). The inspector shows them; nothing was saved.
- **Spec changed but the form did not** — the UI reloads the spec after a successful PUT. A failed
  save leaves the previous spec in place.
- **Fixtures and API disagree** — run `bun run fixtures`; `fixtures/` is generated.
- **Unknown widget / silent fallback** — the widget name must be in `layers.WIDGETS`, in the
  renderer's map (`schema-form-input-widget.tsx`, JSON Forms testers, `RJSF_WIDGETS`), and for RJSF
  in the custom widget registry. `GET /api/types` shows what the server allows.
- **Address branch renders the wrong fields** — RJSF selects the first `oneOf` option until the
  selector is used; TanStack and JSON Forms render nothing until a country is chosen. The country
  is always the discriminator, and its value lives at `address.country`.
- **a11y fails only in the browser** — colour contrast needs layout; jsdom cannot compute it.
  Start `bun run dev` first. Non-text contrast (selected tabs, switch track) is not covered by axe
  at all: keep the token choices described in [ui.md](ui.md).
- **Port already in use** — stop the previous `bun run dev`; the web and API are separate
  processes under `concurrently`.

## Adding a form or a widget

1. Define the Pydantic model in `backend/app/forms/forms.py` and register it in `FORMS`.
2. For a new widget: add it to `WIDGETS` (`layers.py`) with the JSON kinds it renders, add a field
   to the showcase model, map it for RJSF in `exporters.RJSF_WIDGETS`, and implement it in all
   three renderers (TanStack `widgetNames`, JSON Forms testers, RJSF widget registry).
3. Add overlays only if the defaults are not enough; product defaults go in `product.yaml`.
4. `bun run fixtures`, then the checks above.
