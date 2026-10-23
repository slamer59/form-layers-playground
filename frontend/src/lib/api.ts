// The only file that knows the HTTP shape. Everything else sees plain JSON Schema + uischema.
// A GraphQL or other transport only has to re-implement these functions.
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

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, { headers: { "Content-Type": "application/json" }, ...init })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw Object.assign(new Error(`${res.status} ${path}`), { status: res.status, body })
  return body as T
}

export const listForms = () => call<{ forms: string[]; clients: string[] }>("/forms")
export const getSpec = (form: string, client: string) => call<Spec>(`/forms/${form}/${client}/spec`)
export const getCodeSchema = (form: string) => call<JsonSchemaObject>(`/forms/${form}/code-schema`)
export const validate = (form: string, client: string, values: unknown) =>
  call<{ errors: FormError[] }>(`/forms/${form}/${client}/validate`, { method: "POST", body: JSON.stringify({ values }) })
export const getOverlay = (client: string, form: string) => call<FormOverlay>(`/overlays/${client}/${form}`)
export const saveOverlay = (client: string, form: string, overlay: FormOverlay) =>
  call<{ version: number }>(`/overlays/${client}/${form}`, { method: "PUT", body: JSON.stringify(overlay) })
