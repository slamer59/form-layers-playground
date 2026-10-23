# Overlays

An overlay is configuration applied on top of a Layer-0 Pydantic model. Product defaults and
client customizations share one format (`FormOverlay`), so YAML, a future DB row and the editor UI
are interchangeable.

## Format

```yaml
registration:
  fields:
    email: {label: Work email, required: true}
    age: {widget: slider, span: 2, min: 18}
    comment: {hidden: true}
  order: [name, email, age, has_allergies, allergies]
  layout:
    - {columns: 2, fields: [name, email]}
    - {columns: 3, fields: [age, has_allergies, comment]}
  rules:
    - when: [{field: has_allergies, op: eq, value: true}]
      show: [allergies]
      require: [allergies]
```

Nested objects and union branches use the **same** `layout` list with dotted keys; a row has one
scope (all its fields share the same parent):

```yaml
address:
  layout:
    - {columns: 2, fields: [name, address]}                       # top-level row
    - {columns: 2, fields: [address.postal_code, address.city]}   # address sublayout
    - {columns: 2, fields: [address.has_cedex, address.cedex]}
    - {columns: 1, fields: [billing_address.street]}              # billing_address sublayout
```

`FieldOverlay`: `label`, `help`, `placeholder`, `widget`, `hidden`, `span`, `required`, `choices`,
`min`, `max`. Unknown keys are rejected (`extra="forbid"`).

`RuleSpec`: `when` is a list of `{field, op: eq|in|filled, value?}` (all must hold); `show` lists
fields visible only when it holds; `require` lists fields required when it holds. A
`show`/`require` target that is not shown has its value reset to its default.

## Tighten-only

`check_overlay` refuses anything that would loosen the code contract:

- a widget must be registered for the field's JSON kind (`WIDGETS`);
- `required: false` on a required-in-code field is refused;
- a required field cannot be hidden;
- `choices` must be a non-empty subset of the enum;
- `min`/`max` cannot be looser than the code limits;
- a `span` cannot exceed its row's columns;
- a layout row must hold one scope: all fields top-level, or all sharing one parent
  (`address.*`); mixing scopes, or mixing top-level with dotted, is refused;
- a dotted row field must exist in at least one branch of its parent, and appear only once per
  scope (the same leaf may exist under two parents);
- rule conditions must sit at one object level, and targets at or below it.

`GET /api/forms/{form}/code-schema` is the untightened baseline the inspector compares against.

## Dotted keys (nested fields)

Nested fields of plain models and discriminated unions are addressed with dotted keys:

```yaml
address:
  fields:
    address.cedex: {label: CEDEX code, help: "Business mail routing code"}
    address.unit: {label: Apartment or suite number}
  rules:
    - when: [{field: address.has_cedex, op: eq, value: true}]
      show: [address.cedex]
      require: [address.cedex]
```

What works for a dotted key: `label`, `help`, `placeholder`, `widget`, `hidden`, `span`, and — through
a derived model per path — `required`, `choices`, `min`, `max`. `layers.resolve` emits nested
`options.detail` Controls so every renderer can apply labels and SHOW rules inside the branch.
Layout rows with dotted keys are filtered per branch (fields the branch lacks are dropped, emptied
rows removed, unlisted branch fields appended one per row) and written to that branch object's
`x-ui.layout`, with per-field `x-ui.span`. That is what all three renderers already read.

## What stays out of reach, and the alternatives

1. **No branch-specific path.** `address.cedex` means "the branch(es) that declare `cedex`"; there
   is no `address[US].state`, so `postal_code` cannot be relabelled for FR only, and tighten-only
   checks must hold in every branch declaring the field.
   - Alternative: accept `address.US.postal_code` (the catalogue already keys branches this way in
     `/api/forms/{form}/fields`), derive the US branch model, and emit branch-scoped `detail`.
     Costs per-renderer branch detail merging and branch-scoped rules.
   - Cheaper: put the branch-specific label in the branch model's Layer-0 `x-ui`.

2. **A nested row applies to every branch of its parent, and order stays top-level.**
   `address.state` is dropped on non-US branches; one row can therefore describe a layout for all
   branches. Spans come from `overlay.fields["address.cedex"].span` and are applied per branch.
   Still missing: a layout for one branch alone (e.g. `address.US.*` as a distinct scope) and nested
   `order`. The row format already carries the scope, so both would extend it without a new key.

3. **Rule conditions must stay at one object level; targets must sit at or below it.**
   - This is a `check_overlay`/`_wrap` restriction, not a renderer one: a rule condition has an
     absolute `scope`, so a top-level Control can already read a nested value.
   - Alternative: allow `when` fields at any depth and build the `if`/`then` by wrapping up from the
     common ancestor. The Python validators stay unchanged; only schema-conditional generation and
     the uischema targeting change.

4. **Paths stop at `list[Model]`, `dict`, and recursive models.**
   - Alternative A (value-shaped): a path syntax (`items[].sku`, `scores.*`) with a visited-set or
     depth cap; derive item models and emit per-item uischema (RJSF `ui:items`, JSON Forms array
     uischema, TanStack array item). Largest change.
   - Alternative B (recommended for shared models): a type-level map
     `types: {Item: {fields: {sku: {label: ...}}}}` applied everywhere `Item` is used (lists,
     recursion, unions). No path syntax, no per-item derivation; loses per-usage customization.

5. **Derived `$defs` names** (`FrAddress__address`) are observable in the exported schema.
   - Alternative: derive one model per branch (merge two overlays on the same branch), or keep the
     derived model but set a stable `title`/`model_config` and a deterministic name.

Each alternative is backward compatible with today's dotted keys; the recommended order is nested
layout (2), branch paths (1), cross-level rules (3), type-level overrides (4), naming polish (5).

## Worked example: `has_cedex -> cedex`

The dependency is expressed three times, on purpose, at three levels:

1. **Model** (`forms.py`): `has_cedex: bool`, `cedex: str | None`, and a model validator that
   requires `cedex` when the flag is ticked and clears it when unticked. This is the server gate.
2. **Overlay** (`product.yaml`): the rule `address.has_cedex -> show/require address.cedex`.
3. **Schema**: `resolve()` turns that rule into `allOf/if-then` for the browser (AJV) and the
   uischema rule for visibility.

Nesting `cedex` as a model (`cedex: Cedex | None`) would not remove the validator — Pydantic has
no declarative "required if sibling is true" — and it would change the data shape to `cedex.code`
and add a nesting level for one string. A discriminated nested model expresses the dependency
structurally but moves the flag inside the nested object and gives the UI a branch selector plus a
sub-object. The flat flag + validator + overlay rule keeps the form, paths and renderers at one
level while both the server and the client enforce the same rule.
