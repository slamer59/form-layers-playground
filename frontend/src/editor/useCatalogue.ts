// Fetches the Python catalogue once per form: GET /api/types and GET /api/forms/{form}/fields in
// parallel, independent of overlay saves. The editor passes the result down; no per-field requests.
import { useEffect, useState } from "react"
import { getFields, getTypes, type FieldCapability, type TypeCapability } from "@/lib/api"

export type CatalogueState = {
  types: TypeCapability[]
  fields: Record<string, FieldCapability>
  loading: boolean
  error: string | null
}

export function useCatalogue(form: string): CatalogueState {
  const [state, setState] = useState<CatalogueState>({ types: [], fields: {}, loading: true, error: null })
  useEffect(() => {
    let live = true
    setState({ types: [], fields: {}, loading: true, error: null })
    Promise.all([getTypes(), getFields(form)])
      .then(([types, fields]) => {
        // The field endpoint carries the type id; join the kind from /api/types so wording and the
        // numeric guard use the Python catalogue's vocabulary ("integer"), never a local map.
        const kinds = new Map(types.types.map((t) => [t.id, t.kind]))
        const entries = Object.fromEntries(Object.entries(fields.fields).map(([key, entry]) => [
          key, { ...entry, kind: entry.kind ?? kinds.get(entry.type) ?? null },
        ]))
        if (live) setState({ types: types.types, fields: entries, loading: false, error: null })
      })
      .catch((e: unknown) => {
        if (live) setState({ types: [], fields: {}, loading: false, error: (e as Error).message })
      })
    return () => { live = false }
  }, [form])
  return state
}
