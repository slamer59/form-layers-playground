// Pure logic for the field editor: the tighten-only guard over one field's Python-catalogue entry.
// Allowed widgets, default widget, code limits and choices come from GET /api/types and
// GET /api/forms/{form}/fields; this file no longer mirrors the widget registry by hand. No React here.
import type { FieldCapability } from "@/lib/api"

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

export function flattenOptional(prop: JsonProp): JsonProp {
  if (!prop.anyOf) return prop
  const rest = prop.anyOf.filter((a) => a.type !== "null")
  if (rest.length !== 1) return prop
  const { anyOf: _drop, ...base } = prop
  return { ...base, ...rest[0] }
}

/** Kind of a raw JSON Schema property. The catalogue's `kind` is the authority for fields. */
export function kindOf(raw: JsonProp): Kind {
  const prop = flattenOptional(raw)
  if (prop.enum) return "enum"
  if (prop.type === "array" && prop.items?.enum) return "enum[]"
  if (prop.format === "date") return "date"
  return (prop.type as Kind) ?? "string"
}

/** Widgets the server allows for this field, in the server's order. */
export const allowedWidgets = (entry: FieldCapability): string[] => entry.widgets

/** The server's default widget (empty when the type has no widget choice). */
export const defaultWidget = (entry: FieldCapability): string => entry.default_widget ?? ""

/** Tighten-only: returns the reasons an overlay would break or loosen the code's contract.
 *  `entry` is the field's catalogue entry (GET /api/forms/{form}/fields), so the allowed widgets,
 *  status, code limits and choices are exactly what the Python side publishes. */
export function checkFieldOverlay(entry: FieldCapability, o: FieldOverlay): string[] {
  const kind = entry.kind ?? entry.type
  const errors: string[] = []
  if (o.widget && !entry.widgets.includes(o.widget)) errors.push(`widget '${o.widget}' can't render ${kind} fields`)
  if (o.required === false && entry.required) errors.push("required in code, can't be made optional")
  if (o.hidden && (entry.required || o.required)) errors.push("a required field can't be hidden")
  if (o.choices) {
    const allowed = entry.choices
    if (!allowed) errors.push("choices only apply to enum fields")
    else if (o.choices.length === 0) errors.push("choices can't be empty")
    else {
      const extra = o.choices.filter((c) => !allowed.includes(c))
      if (extra.length) errors.push(`choices ${extra.join(", ")} not allowed by code`)
    }
  }
  const { minimum, maximum } = entry.limits
  if (o.min != null && minimum != null && o.min < minimum) errors.push(`min ${o.min} is looser than code (${minimum})`)
  if (o.max != null && maximum != null && o.max > maximum) errors.push(`max ${o.max} is looser than code (${maximum})`)
  return errors
}

/** Set or clear one property; empty values remove the key so the overlay stays minimal. */
export function withProp<K extends keyof FieldOverlay>(o: FieldOverlay, key: K, value: FieldOverlay[K] | "" | undefined): FieldOverlay {
  const next = { ...o }
  if (value === "" || value === undefined) delete next[key]
  else next[key] = value as FieldOverlay[K]
  return next
}
