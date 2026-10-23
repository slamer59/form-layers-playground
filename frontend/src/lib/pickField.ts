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
