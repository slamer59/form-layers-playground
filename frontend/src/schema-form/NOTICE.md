# NOTICE

This directory contains code adapted from **PrefectHQ/prefect**
(`ui-v2/src/components/schemas`, commit `cca94fdeb21ec2d53af14d396d2657f54ca0083b`),
licensed under the Apache License 2.0 (see `LICENSE`). A pristine upstream copy lives in
`frontend/third_party/prefect`.

Modified: yes. Every copied file carries an
`// Adapted from PrefectHQ/prefect (Apache-2.0), modified` header. Changes:

- Removed all Prefect-specific code: `prefect-kind-*` inputs and types, block documents,
  jinja / workspace-variable kinds, `resolveBlockReferences`, `toBlockReferenceRequest`,
  `convertValueToPrefectKind`, `@/api/prefect`, msw / `@tests` mocks, storybook files,
  `schema-display`, snapshots.
- Replaced every `openapi-typescript` type with hand-written JSON Schema types
  (`types/json-schema.ts`); error types are hand-written (`types/errors.ts`).
- Replaced Prefect UI primitives (`../ui/*`, combobox, calendar, date-time picker, tag badge)
  with the repository's shadcn components; native date / datetime inputs.
- Validation is client-side ajv (`utilities/ajv.ts`) instead of a server call.
- New (not from upstream): uischema widget overrides (`schema-form-input-widget.tsx`),
  discriminated unions, dict / additionalProperties key-value editor, if/then/else
  resolution from live values, `const` input, recursion guard (depth-based lazy collapse).
- `uuid` replaced by a local key counter; array list now follows external value changes.
