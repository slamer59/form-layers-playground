// REST transport: FastAPI on /api (Vite proxies it to :8000 in dev). Same contract as api.graphql.ts.
import type {
  Api, FieldsResponse, FormError, FormOverlay, FormsResponse, JsonSchemaObject, Spec, TypesResponse,
} from "./api.types"

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, { headers: { "Content-Type": "application/json" }, ...init })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw Object.assign(new Error(`${res.status} ${path}`), { status: res.status, body })
  return body as T
}

export const restApi: Api = {
  listForms: () => call<FormsResponse>("/forms"),
  getSpec: (form, client, showHidden = false) =>
    call<Spec>(`/forms/${form}/${client}/spec${showHidden ? "?show_hidden=true" : ""}`),
  getTypes: () => call<TypesResponse>("/types"),
  getFields: (form) => call<FieldsResponse>(`/forms/${form}/fields`),
  getCodeSchema: (form) => call<JsonSchemaObject>(`/forms/${form}/code-schema`),
  validate: (form, client, values) =>
    call<{ errors: FormError[] }>(`/forms/${form}/${client}/validate`, { method: "POST", body: JSON.stringify({ values }) }),
  getOverlay: (client, form) => call<FormOverlay>(`/overlays/${client}/${form}`),
  saveOverlay: (client, form, overlay) =>
    call<{ version: number }>(`/overlays/${client}/${form}`, { method: "PUT", body: JSON.stringify(overlay) }),
}
