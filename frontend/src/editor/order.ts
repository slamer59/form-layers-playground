// Pure helpers for the field outline. Mirrors resolve() in backend/app/forms/layers.py:
// `order or list(props)`, then fields absent from the order are appended. No React here.
import { arrayMove } from "@dnd-kit/sortable"

/** Listed fields first (unknown/duplicate keys dropped), then the rest in schema order. */
export function effectiveOrder(propKeys: string[], overlayOrder: string[] | undefined): string[] {
  const known = new Set(propKeys)
  const seen = new Set<string>()
  const listed = (overlayOrder ?? []).filter((k) => known.has(k) && !seen.has(k) && seen.add(k))
  return [...listed, ...propKeys.filter((k) => !seen.has(k))]
}

/** Move `active` to the position currently held by `over`. Returns the same array on a no-op. */
export function moveField(order: string[], active: string, over: string): string[] {
  const from = order.indexOf(active)
  const to = order.indexOf(over)
  if (from < 0 || to < 0 || from === to) return order
  return arrayMove(order, from, to)
}

export const sameOrder = (a: string[], b: string[]) => a.length === b.length && a.every((k, i) => k === b[i])
