/**
 * Fallback used only when the server spec carries no `rjsf` block: derive an RJSF
 * uiSchema from our JSON Forms-style uischema. Lossy by design (see quirks):
 *  - properties absent from the uischema are hidden (acme has no `comment`)
 *  - `rule: SHOW` cannot be expressed in RJSF; conditional visibility is only
 *    reproduced when the schema itself uses if/then to introduce the property.
 */
type Json = Record<string, unknown>
const WIDGET: Record<string, string | undefined> = {
  input: undefined,
  textarea: 'textarea',
  slider: 'range',
  checkbox: 'checkbox',
  checkboxes: 'checkboxes',
  multiselect: 'checkboxes',
  radio: 'radio',
  select: 'select',
  switch: 'checkbox',
}

export type RjsfSpec = { schema: Json; uiSchema: Json }

export function deriveRjsf(schema: Json, uischema: Json): RjsfSpec {
  const ui: Json = {}
  const listed: string[] = []
  const rows: Json[] = []
  const walk = (el: Json) => {
    if (el.type === 'HorizontalLayout' && Array.isArray(el.elements)) {
      const o = (el.options ?? {}) as { columns?: number; spans?: number[] }
      const before = listed.length
      ;(el.elements as Json[]).forEach(walk)
      const fields = listed.slice(before)
      rows.push({ columns: o.columns ?? fields.length, fields, spans: o.spans ?? fields.map(() => 1) })
      return
    }
    if (Array.isArray(el.elements)) return (el.elements as Json[]).forEach(walk)
    if (el.type !== 'Control' || typeof el.scope !== 'string') return
    const name = el.scope.replace('#/properties/', '')
    listed.push(name)
    const o = (el.options ?? {}) as Json
    const u: Json = {}
    const w = WIDGET[o.widget as string]
    if (w) u['ui:widget'] = w
    if (el.label) u['ui:title'] = el.label
    if (o.placeholder) u['ui:placeholder'] = o.placeholder
    const help = (el.help ?? o.help) as string | undefined
    if (help) u['ui:help'] = help
    ui[name] = u
  }
  walk(uischema)
  const props = Object.keys((schema.properties ?? {}) as Json)
  for (const p of props) if (!listed.includes(p)) ui[p] = { 'ui:widget': 'hidden' }
  ui['ui:order'] = [...listed, '*']
  if (rows.length) ui['ui:layout'] = rows
  return { schema, uiSchema: ui }
}
