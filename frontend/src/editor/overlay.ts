// Pure logic for the field editor: widget registry and the tighten-only guard.
// Mirrors WIDGETS / check_overlay in backend/app/forms/layers.py. No React here.

export type JsonProp = {
  type?: string
  title?: string
  format?: string
  enum?: unknown[]
  items?: { enum?: unknown[] }
  minimum?: number
  maximum?: number
  anyOf?: JsonProp[]
}

export type FieldOverlay = {
  label?: string
  help?: string
  placeholder?: string
  widget?: string
  hidden?: boolean
  /** width in cells of its layout row */
  span?: number
  required?: boolean
  choices?: unknown[]
  min?: number
  max?: number
}

export type Kind = "string" | "integer" | "number" | "boolean" | "enum" | "enum[]" | "date"

export const WIDGETS: Record<string, Kind[]> = {
  input: ["string", "integer", "number"],
  textarea: ["string"],
  password: ["string"],
  slider: ["integer", "number"],
  checkbox: ["boolean"],
  switch: ["boolean"],
  radio: ["enum"],
  select: ["enum"],
  combobox: ["enum"],
  checkboxes: ["enum[]"],
  multiselect: ["enum[]"],
  date: ["date"],
}

export function flattenOptional(prop: JsonProp): JsonProp {
  if (!prop.anyOf) return prop
  const rest = prop.anyOf.filter((a) => a.type !== "null")
  if (rest.length !== 1) return prop
  const { anyOf: _drop, ...base } = prop
  return { ...base, ...rest[0] }
}

export function kindOf(raw: JsonProp): Kind {
  const prop = flattenOptional(raw)
  if (prop.enum) return "enum"
  if (prop.type === "array" && prop.items?.enum) return "enum[]"
  if (prop.format === "date") return "date"
  return (prop.type as Kind) ?? "string"
}

export function defaultWidget(raw: JsonProp): string {
  const kind = kindOf(raw)
  if (kind === "enum") return (flattenOptional(raw).enum?.length ?? 0) <= 4 ? "radio" : "select"
  const byKind: Partial<Record<Kind, string>> = { boolean: "checkbox", "enum[]": "checkboxes", date: "date" }
  return byKind[kind] ?? "input"
}

export const allowedWidgets = (raw: JsonProp): string[] =>
  Object.keys(WIDGETS).filter((w) => WIDGETS[w].includes(kindOf(raw)))

/** Tighten-only: returns the reasons an overlay would break or loosen the code's contract. */
export function checkFieldOverlay(raw: JsonProp, requiredInCode: boolean, o: FieldOverlay): string[] {
  const prop = flattenOptional(raw)
  const kind = kindOf(raw)
  const errors: string[] = []
  if (o.widget && !WIDGETS[o.widget]?.includes(kind)) errors.push(`widget '${o.widget}' can't render ${kind} fields`)
  if (o.required === false && requiredInCode) errors.push("required in code, can't be made optional")
  if (o.hidden && (requiredInCode || o.required)) errors.push("a required field can't be hidden")
  if (o.choices) {
    const allowed = prop.enum ?? prop.items?.enum
    if (!allowed) errors.push("choices only apply to enum fields")
    else if (o.choices.length === 0) errors.push("choices can't be empty")
    else {
      const extra = o.choices.filter((c) => !allowed.includes(c))
      if (extra.length) errors.push(`choices ${extra.join(", ")} not allowed by code`)
    }
  }
  if (o.min != null && prop.minimum != null && o.min < prop.minimum) errors.push(`min ${o.min} is looser than code (${prop.minimum})`)
  if (o.max != null && prop.maximum != null && o.max > prop.maximum) errors.push(`max ${o.max} is looser than code (${prop.maximum})`)
  return errors
}

/** Set or clear one property; empty values remove the key so the overlay stays minimal. */
export function withProp<K extends keyof FieldOverlay>(o: FieldOverlay, key: K, value: FieldOverlay[K] | "" | undefined): FieldOverlay {
  const next = { ...o }
  if (value === "" || value === undefined) delete next[key]
  else next[key] = value as FieldOverlay[K]
  return next
}
