// The only module the UI imports for data. It picks a transport (REST or GraphQL) and delegates;
// both implement `Api` and normalise to the same shapes, so no caller changes.
// Switch at runtime from the sidebar (persisted in localStorage, reloads the page).
import type { Api, Transport } from "./api.types"
import { graphqlApi } from "./api.graphql"
import { restApi } from "./api.rest"

export type {
  Api, CapabilityStatus, FieldCapability, FieldsResponse, FormError, FormOverlay, FormsResponse,
  JsonSchemaObject, RuleSpec, Spec, Transport, TypeCapability, TypesResponse,
} from "./api.types"

const KEY = "form-layers.transport"

function stored(): Transport {
  if (typeof localStorage === "undefined") return "rest"
  return localStorage.getItem(KEY) === "graphql" ? "graphql" : "rest"
}

let current: Transport = stored()

export const getTransport = (): Transport => current

/** Persist the choice. Callers reload so every hook refetches from the new backend. */
export function setTransport(next: Transport): void {
  current = next
  if (typeof localStorage !== "undefined") localStorage.setItem(KEY, next)
}

const impl = (): Api => (current === "graphql" ? graphqlApi : restApi)

export const listForms: Api["listForms"] = (...a) => impl().listForms(...a)
export const getSpec: Api["getSpec"] = (...a) => impl().getSpec(...a)
export const getTypes: Api["getTypes"] = (...a) => impl().getTypes(...a)
export const getFields: Api["getFields"] = (...a) => impl().getFields(...a)
export const getCodeSchema: Api["getCodeSchema"] = (...a) => impl().getCodeSchema(...a)
export const validate: Api["validate"] = (...a) => impl().validate(...a)
export const getOverlay: Api["getOverlay"] = (...a) => impl().getOverlay(...a)
export const saveOverlay: Api["saveOverlay"] = (...a) => impl().saveOverlay(...a)
