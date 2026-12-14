// Transport-neutral API contract. Both api.rest.ts and api.graphql.ts implement `Api`, so the
// editor/pages do not know which backend answers. FieldOverlay stays in editor/overlay.ts (type-only
// cycle is fine: imports are erased).
import type { FieldOverlay } from "@/editor/overlay"
import type { UiSchema } from "@/renderers/tanstack"
import type { JsonSchema } from "@/schema-form/types/json-schema"

export type JsonSchemaObject = JsonSchema & { properties: Record<string, JsonSchema>; required?: string[] }
export type Spec = {
  schema: JsonSchemaObject
  uischema: UiSchema
  rjsf: { schema: Record<string, unknown>; uiSchema: Record<string, unknown> }
  version: number
}
export type FormError = { path: string[]; message: string }
export type RuleSpec = { when: { field: string; op: "eq" | "in" | "filled"; value?: unknown }[]; show: string[]; require: string[] }
export type FormOverlay = { fields?: Record<string, FieldOverlay>; order?: string[]; layout?: { columns: number; fields: string[] }[]; rules?: RuleSpec[] }
export type FormsResponse = { forms: string[]; clients: string[] }

/** GET /api/types: what can be chosen for one Pydantic type (the Python registry is the only source). */
export type CapabilityStatus = "editable" | "limited"
export type TypeCapability = {
  id: string
  python: string
  json: string
  kind: string | null
  default_widget: string | null
  widgets: string[]
  overlay: string[]
  status: CapabilityStatus
  note: string
}
/** GET /api/forms/{form}/fields: the same entry per field, plus the code limits an overlay may tighten.
 *  Nested fields use dotted keys and carry `path` (the overlay key shared by union branches), `parent`
 *  and, inside a union, `branch`. */
export type FieldCapability = {
  type: string
  /** Catalogue kind (`string`, `integer`, …); the field endpoint omits it, so fall back to `type`. */
  kind?: string | null
  title: string | null
  required: boolean
  status: CapabilityStatus
  widgets: string[]
  default_widget: string | null
  overlay: string[]
  limits: { minimum?: number; maximum?: number }
  choices: unknown[] | null
  note: string
  path?: string
  parent?: string
  branch?: string
}
export type FieldsResponse = { fields: Record<string, FieldCapability> }
export type TypesResponse = { types: TypeCapability[] }

/** Every transport the UI can talk to. */
export type Transport = "rest" | "graphql"

export type Api = {
  listForms: () => Promise<FormsResponse>
  getSpec: (form: string, client: string, showHidden?: boolean) => Promise<Spec>
  getTypes: () => Promise<TypesResponse>
  getFields: (form: string) => Promise<FieldsResponse>
  getCodeSchema: (form: string) => Promise<JsonSchemaObject>
  validate: (form: string, client: string, values: unknown) => Promise<{ errors: FormError[] }>
  getOverlay: (client: string, form: string) => Promise<FormOverlay>
  saveOverlay: (client: string, form: string, overlay: FormOverlay) => Promise<{ version: number }>
}
