import type { Spec } from "@/lib/api"

/** A spec reduced to one top-level field, for every renderer (conditions and ordering dropped). */
export function pickField(spec: Spec, key: string): Spec {
  const only = <T extends { properties?: Record<string, unknown> }>(schema: T): T => {
    const { allOf: _a, title: _t, description: _d, ...rest } = schema as T & { allOf?: unknown; title?: unknown; description?: unknown }
    return { ...rest, properties: { [key]: schema.properties?.[key] }, required: ((schema as { required?: string[] }).required ?? []).filter((k) => k === key) } as unknown as T
  }
  const ui = spec.uischema as { elements?: { scope?: string }[] }
  const rjsfUi = { ...spec.rjsf.uiSchema } as Record<string, unknown>
  if ("ui:order" in rjsfUi) rjsfUi["ui:order"] = [key]
  return {
    ...spec,
    schema: only(spec.schema),
    uischema: { ...spec.uischema, elements: (ui.elements ?? []).filter((e) => e.scope?.endsWith(`/${key}`)) } as Spec["uischema"],
    rjsf: { schema: only(spec.rjsf.schema as { properties?: Record<string, unknown> }), uiSchema: rjsfUi },
  }
}

type Json = Record<string, unknown>
const keyOf = (scope: unknown) => (typeof scope === "string" ? scope.replace(/^#\/properties\//, "") : "")

/** Keep the controls of `keys` inside nested layouts; spans stay aligned, layouts left empty are dropped. */
function pruneUi(el: Json, keys: Set<string>): Json | null {
  if (el.type === "Control") return keys.has(keyOf(el.scope)) ? el : null
  if (!Array.isArray(el.elements)) return el
  const kept: { el: Json; i: number }[] = []
  ;(el.elements as Json[]).forEach((c, i) => { const p = pruneUi(c, keys); if (p) kept.push({ el: p, i }) })
  if (!kept.length) return null
  const out: Json = { ...el, elements: kept.map((k) => k.el) }
  const o = el.options as { spans?: number[] } | undefined
  if (Array.isArray(o?.spans)) out.options = { ...o, spans: kept.map((k) => o!.spans![k.i] ?? 1) }
  return out
}

/**
 * A spec reduced to several top-level fields, for every renderer. Layout rows, spans and SHOW rules of the kept
 * controls survive, so a rule may depend on a field shown in another step: give the renderer the FULL value.
 */
export function pickFields(spec: Spec, keys: string[]): Spec {
  const set = new Set(keys)
  const only = (schema: Json): Json => {
    const { allOf: _a, ...rest } = schema
    const props = (schema.properties ?? {}) as Json
    return {
      ...rest,
      properties: Object.fromEntries(Object.entries(props).filter(([k]) => set.has(k))),
      required: ((schema.required as string[] | undefined) ?? []).filter((k) => set.has(k)),
    }
  }
  const ui = spec.uischema as unknown as Json
  const pruned = pruneUi(ui, set) ?? { ...ui, elements: [] }
  const rjsfUi = { ...spec.rjsf.uiSchema } as Json
  const have = Object.keys(((spec.rjsf.schema as Json).properties ?? {}) as Json).filter((k) => set.has(k))
  if (Array.isArray(rjsfUi["ui:order"])) {
    const order = (rjsfUi["ui:order"] as string[]).filter((k) => k === "*" || set.has(k))
    rjsfUi["ui:order"] = [...order, ...(order.includes("*") ? [] : have.filter((k) => !order.includes(k)))]
  }
  if (Array.isArray(rjsfUi["ui:layout"])) {
    rjsfUi["ui:layout"] = (rjsfUi["ui:layout"] as { fields: string[]; spans?: number[] }[])
      .map((r) => {
        const idx = r.fields.map((f, i) => (set.has(f) ? i : -1)).filter((i) => i >= 0)
        return { ...r, fields: idx.map((i) => r.fields[i]), ...(r.spans ? { spans: idx.map((i) => r.spans![i] ?? 1) } : {}) }
      })
      .filter((r) => r.fields.length > 0)
  }
  for (const k of Object.keys(rjsfUi)) if (!k.startsWith("ui:") && !set.has(k)) delete rjsfUi[k]
  return {
    ...spec,
    schema: only(spec.schema as unknown as Json) as unknown as Spec["schema"],
    uischema: pruned as unknown as Spec["uischema"],
    rjsf: { schema: only(spec.rjsf.schema), uiSchema: rjsfUi },
  }
}
