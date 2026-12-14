// GraphQL transport: Strawberry on /graphql (Vite proxies it to :8001 in dev).
// Same contract as api.rest.ts: response shapes are normalised back to the REST ones so callers
// (FormWorkbench, useCatalogue, StepForm, pages) stay transport-agnostic.
import type { FieldOverlay } from "@/editor/overlay"
import type {
  Api, FieldCapability, FormError, FormOverlay, FormsResponse, JsonSchemaObject, Spec, TypeCapability,
} from "./api.types"
import {
  CODE_SCHEMA, FIELDS, FORMS, OVERLAY, SAVE_OVERLAY, SPEC, TYPES, VALIDATE,
} from "./graphql.queries"
import { operationName, recordGraphQLCall } from "./graphql-devtools"

const ENDPOINT = import.meta.env.VITE_GRAPHQL_URL ?? "/graphql"

type GqlError = { message: string }
type GqlBody<T> = { data?: T; errors?: GqlError[] }

async function gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const started = performance.now()
  const operation = operationName(query)
  let res: Response
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
    })
  } catch (e) {
    recordGraphQLCall({ operation, query, variables, ms: performance.now() - started, ok: false, errors: [String(e)] })
    throw e
  }
  const body = (await res.json().catch(() => null)) as GqlBody<T> | null
  const errors = body?.errors?.map((e) => e.message)
  recordGraphQLCall({
    operation, query, variables, ms: performance.now() - started,
    ok: !errors?.length && res.ok && body?.data != null,
    response: body?.data ?? null,
    ...(errors?.length ? { errors } : {}),
  })
  // GraphQL reports a failed operation with HTTP 200 + errors[]; shape it like REST's thrown Error.
  if (errors?.length) throw Object.assign(new Error(errors[0]), { status: res.status, body })
  if (!res.ok || body?.data == null) throw Object.assign(new Error(`${res.status} ${ENDPOINT}`), { status: res.status, body })
  return body.data
}

type RawType = Omit<TypeCapability, "default_widget"> & { defaultWidget: string | null }

type RawField = Omit<FieldCapability, "default_widget" | "path" | "parent" | "branch"> & {
  name: string
  defaultWidget: string | null
  path: string | null
  parent: string | null
  branch: string | null
}

type RawOverlay = {
  fields: {
    name: string
    label: string | null
    help: string | null
    placeholder: string | null
    widget: string | null
    hidden: boolean | null
    span: number | null
    required: boolean | null
    choices: unknown[] | null
    min: number | null
    max: number | null
  }[]
  order: string[] | null
  layout: { columns: number; fields: string[] }[] | null
  rules: {
    when: { field: string; op: "eq" | "in" | "filled"; value?: unknown }[]
    show: string[]
    require: string[]
  }[]
}

/** GraphQL's name-keyed field inputs/objects -> the REST map keyed by field name. */
function overlayFromGql(o: RawOverlay): FormOverlay {
  const fields: Record<string, FieldOverlay> = {}
  for (const { name, ...rest } of o.fields) {
    const clean = Object.fromEntries(Object.entries(rest).filter(([, v]) => v != null)) as FieldOverlay
    if (Object.keys(clean).length > 0) fields[name] = clean
  }
  const out: FormOverlay = {
    fields,
    rules: o.rules.map((r) => ({
      when: r.when.map((c) => ({ field: c.field, op: c.op, ...(c.value == null ? {} : { value: c.value }) })),
      show: r.show,
      require: r.require,
    })),
  }
  if (o.order != null) out.order = o.order
  if (o.layout != null) out.layout = o.layout
  return out
}

function overlayToGql(o: FormOverlay) {
  return {
    fields: Object.entries(o.fields ?? {}).map(([name, f]) => ({ name, ...f })),
    order: o.order ?? null,
    layout: o.layout ?? null,
    rules: (o.rules ?? []).map((r) => ({ when: r.when, show: r.show, require: r.require })),
  }
}

export const graphqlApi: Api = {
  listForms: async () => (await gql<{ forms: FormsResponse }>(FORMS, {})).forms,

  getSpec: async (form, client, showHidden = false) =>
    (await gql<{ spec: Spec }>(SPEC, { form, client, showHidden })).spec,

  getTypes: async () => {
    const { types } = await gql<{ types: RawType[] }>(TYPES, {})
    return { types: types.map(({ defaultWidget, ...t }) => ({ ...t, default_widget: defaultWidget })) }
  },

  getFields: async (form) => {
    const { fields } = await gql<{ fields: RawField[] }>(FIELDS, { form })
    const out: Record<string, FieldCapability> = {}
    for (const { name, defaultWidget, path, parent, branch, ...entry } of fields) {
      out[name] = {
        ...entry,
        default_widget: defaultWidget,
        ...(path != null ? { path } : {}),
        ...(parent != null ? { parent } : {}),
        ...(branch != null ? { branch } : {}),
      }
    }
    return { fields: out }
  },

  getCodeSchema: async (form) =>
    (await gql<{ codeSchema: JsonSchemaObject }>(CODE_SCHEMA, { form })).codeSchema,

  validate: async (form, client, values) =>
    ({ errors: (await gql<{ validate: FormError[] }>(VALIDATE, { form, client, values })).validate }),

  getOverlay: async (client, form) =>
    overlayFromGql((await gql<{ overlay: RawOverlay }>(OVERLAY, { client, form })).overlay),

  saveOverlay: async (client, form, overlay) => {
    const { saveOverlay } = await gql<{ saveOverlay: { version: number | null; errors: string[] } }>(
      SAVE_OVERLAY, { client, form, overlay: overlayToGql(overlay) },
    )
    // Same failure shape as REST's 422: FormWorkbench reads body.detail to list the refusals.
    if (saveOverlay.errors.length)
      throw Object.assign(new Error(`422 /overlays/${client}/${form}`), {
        status: 422, body: { detail: saveOverlay.errors },
      })
    return { version: saveOverlay.version ?? 0 }
  },
}
