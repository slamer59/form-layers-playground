# UI

## Renderer contract

Every renderer is a pure-ish view over the server spec:

```ts
type RendererProps = {
  schema: JsonSchema
  uischema: UiSchema
  value: Record<string, unknown>
  onChange: (value: Record<string, unknown>) => void
  errors?: { path: string[]; message: string }[]
  rjsf?: { schema: object; uiSchema: object }   // RJSF only
}
```

`frontend/src/lib/api.ts` is the only module that knows the HTTP shape. Everything else consumes
plain JSON Schema + uischema.

Three implementations:

| Renderer | Entry | Spec consumption | Widget hints |
|---|---|---|---|
| TanStack Form | `renderers/tanstack/TanstackFormRenderer.tsx` | `uischema.ts` folds the tree into a display schema: order, labels, help, placeholders, hidden removal, layout on `x-ui` | schema `x-widget`, read in `schema-form/schema-form-input-widget.tsx` |
| JSON Forms | `renderers/jsonforms/JsonFormsRenderer.tsx` | uischema used as-is; custom layouts/control renderers | `options.widget` matched by `optionIs` testers |
| RJSF | `renderers/rjsf/RjsfRenderer.tsx` | server `rjsf` block (fallback `deriveRjsf`) | `ui:widget` names mapped by `exporters.RJSF_WIDGETS`; custom widgets in `renderers/rjsf/widgets.tsx` |

Shared by all three:

- `schema-form/layout-grid.tsx` — `GridRow`/`GridCell`, one column below 561px.
- `components/ui/*` — shadcn-style primitives (`data-slot`, `cn`, `cva`).
- `schema-form/utilities/discriminator.ts` — union detection and branch resolution.

## Widget selection

`WIDGETS` in `layers.py` is the single registry: widget name -> JSON kinds it can render. The
overlay may pick any registered widget for the field's kind; the code-level `x-ui.widget` hint is
the default and the registry's `default_widget` is the fallback. The UI never decides legality —
`GET /api/types` and `GET /api/forms/{form}/fields` publish the choice, and `check_overlay`
re-validates on save.

Catalogued widgets: `input`, `textarea`, `password`, `slider`, `checkbox`, `switch`, `radio`,
`select`, `combobox`, `checkboxes`, `multiselect`, `date`, `input-otp`, `input-group`, `toggle`,
`toggle-group`, `native-select`. `frontend/src/lib/widgets.ts` is presentation only (labels, slugs,
showcase field, implementation status).

## Discriminated unions

Backend: `AnyAddress = Annotated[Union[FrAddress, DeAddress, UsAddress, JpAddress],
Field(discriminator="country")]`. Pydantic emits `oneOf` + `discriminator{propertyName, mapping}`
with a `const` tag in each branch. The server validates only the selected branch (and strips the
union `loc` tag from error paths).

- **TanStack** — `schema-form-input-discriminated-union.tsx`. The `widget=select` hint chooses the
  dropdown variant; otherwise tabs. Branches resolve through `getDiscriminatorBranches`
  (`mapping`, then `const`); switching writes `{country: tag}` and drops (or remembers, in tabs
  mode) the other branch's values.
- **JSON Forms** — `renderers/jsonforms/renderers/discriminated.tsx`. One Select plus the selected
  branch dispatched at `p.path`, built from the branch's `x-ui.layout`. Nested Controls from the
  server's `options.detail` are merged into the branch uischema (labels, rules, hidden).
- **RJSF** — stock `oneOf` plus a hidden tag field; `exporters._union_ui` supplies branch
  widget/placeholder hints. The stock selector sets the tag.

Nested dependencies (FR `has_cedex`, US `apartment`, JP `building`, billing on `ship_to_other`)
come from model validators and product overlay rules; see [overlays.md](overlays.md).

## Edit mode (the form is the editor)

There is no separate layout board: Edit mode turns the **real rendered form** into the editor.

```mermaid
sequenceDiagram
  participant E as EditableForm (real form)
  participant I as InspectorBody
  participant W as FormWorkbench
  participant A as API (/api | /graphql)
  E->>W: drag/drop → onLayoutChange(rows) | select key | span
  I->>W: onChange(next FieldOverlay)
  W->>A: PUT /overlays/{client}/{form} (layout + fields)
  A-->>W: {version} | 422 reasons
  W->>A: GET spec(?show_hidden=true) + overlay + code-schema
  A-->>W: resolved spec (hidden/section fields present)
  W-->>E: re-measured boxes, sections, row controls
```

- **Drag and drop on the form.** Every measured field gets a box; drag it or use its
  `Move <key>` grip (Space/Enter, arrows, Space, Esc) to reorder. Drops are `before`/`after`
  another field or on the background (own row). Cross-scope drops are refused. The drop preview is
  a line; the drag image is the real field.
- **Rows are managed in place.** Each measured row carries controls (visible, in the first field's
  header line): `Row N` / `address · N`, column chips 1–4, ↑/↓ (a group moves with its section),
  remove for empty rows, `+ Add row` at the end. Labels are counted per scope.
- **Sections.** Nested objects and union branches render as `fieldset` + `legend` (legend from the
  branch/model `title`, e.g. “France”), with their own rows and spans. Their fields are draggable
  like top-level ones, but only within their scope.
- **One layout source.** All of it writes the `layout` list; nested rows use dotted keys
  (`address.city`) and are canonicalized as sections directly after their parent row.
- **Values are inert.** While edit mode is on, the renderer subtree is `inert` with pointer/text
  selection disabled and a focus guard, so dragging/clicking cannot change values. Only the overlay
  boxes, grips, row controls and Edit pills are interactive.
- **Stacked union branches.** Edit mode fetches `spec?show_hidden=true`: overlay-hidden controls and
  SHOW-conditional controls stay in the uischema without rules, and every discriminated-union
  Control is marked `options.previewBranches`. Each branch is then rendered as its own real section
  — `France`, `Germany`, `United States`, `Japan` — with that branch's fields, layout and spans,
  separated by a rule, and no country selector. Fields the current value cannot render are no
  longer collapsed into one attribute sheet; each variation is visible and editable. Duplicated
  dotted keys across stacked branches are deduplicated by the editor mapping (one box per key).
- **Inspector.** `useCatalogue` fetches the catalogue once through `lib/api` (REST `GET /api/types` +
  `GET /api/forms/{form}/fields`, or the GraphQL `types` + `fields` queries);
  `catalogue.ts` dedupes union branches by `path`, so `address.cedex` is one row with branch
  context. `FieldList` selects top-level or dotted keys; `InspectorBody` offers exactly the server's
  widgets/limits/choices; `TypesTable` renders `/api/types` read-only.
- Layout saves are optimistic (rows shown immediately, rolled back on 422); presentation edits
  take effect after the save + the re-resolved spec arrives.

## Accessibility

- `cd frontend && bun run a11y` scans every page in `scripts/a11y.mjs` (plain, edit mode, edit
  mode with a field selected) in Chromium with axe-core, including colour contrast. Exit 1 on
  serious/critical violations. Needs dev servers; `BASE_URL` overrides the origin; `--json` prints
  a summary.
- `bunx vitest run src/a11y` checks each renderer with vitest-axe (structure only; no layout).
- Contrast invariants beyond axe's text rule (WCAG 1.4.11, non-text 3:1):
  - selected `TabsTrigger` uses `bg-primary` / `text-primary-foreground` (7.2:1 text, 6.05:1 against
    the list) instead of the near-white shadcn default;
  - unchecked `Switch` track is `bg-foreground/70` (~8:1 against the thumb), not `bg-input`;
  - informative state is never colour-only: complete/error steps also carry visually hidden text.
- `Stepper` primitives: `nav > ol > li > button`, `aria-current="step"`, roving tabindex
  (arrows/Home/End), disabled steps skipped, drag reorder by a real button with keyboard sensors
  and announcements. Both demos are in the a11y page list.
