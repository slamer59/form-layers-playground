// Pure drop math for dragging the REAL rendered fields (EditableForm). The layout is always the one
// `layout.ts` owns: one flat list of rows, dotted keys for nested scopes, canonicalized with the
// sections map. Nothing here knows about dnd-kit, so pointer and keyboard paths share the same rules.
import { canonicalLayout, layoutScope, moveField, type LayoutRow } from "./layout"

/** Where a drop lands: before/after a field, or on the background (its own new row in its scope). */
export type DropWhere = "before" | "after" | "row"

/** A measured box, in the same coordinate space for the dragged and the hovered field. */
export type DropBox = { left: number; top: number; width: number; height: number }

export type DropRequest = {
  rows: LayoutRow[]
  /** The field being dragged. */
  active: string
  /** The field under the drop point; ignored for a background drop. */
  over?: string | null
  where: DropWhere
  /** Nested parents, used to put each scope's rows back under its parent control. */
  sections?: Record<string, unknown>
}

const sameLayout = (a: LayoutRow[], b: LayoutRow[]) =>
  a.length === b.length
  && a.every((r, i) => r.columns === b[i].columns && r.fields.length === b[i].fields.length
    && r.fields.every((f, j) => f === b[i].fields[j]))

/**
 * Next layout for dropping `active` on `over` (`where` before/after) or on the background
 * (`where: "row"`: its own row, in the field's scope). Returns null when the drop is refused:
 * an unknown field, a field from another object level, or a drop that changes nothing.
 *
 * Rows always go through `canonicalLayout`, so a nested row lands in its section and callers keep
 * saving the single list they already have.
 */
export function dropTarget({ rows, active, over, where, sections = {} }: DropRequest): LayoutRow[] | null {
  if (!rows.some((r) => r.fields.includes(active))) return null

  let next: LayoutRow[]
  if (where === "row") {
    // Append, then let canonicalLayout pull the row under its parent (top-level rows stay last).
    next = moveField(rows, active, rows.length, null)
  } else {
    if (over === undefined || over === null || over === active || !rows.some((r) => r.fields.includes(over))) return null
    // A dotted field can never join a top-level row, nor another parent's row.
    if (layoutScope(active) !== layoutScope(over)) return null
    const ri = rows.findIndex((r) => r.fields.includes(over))
    const row = rows[ri]
    // moveField adjusts the index itself when the field comes out of the same row.
    const at = row.fields.indexOf(over) + (where === "after" ? 1 : 0)
    next = moveField(rows, active, ri, at)
  }

  const ordered = canonicalLayout(next, sections)
  return sameLayout(rows, ordered) ? null : ordered
}

/**
 * Sortable semantics for a keyboard drag: moving forward inside a row lands after `over`, any other
 * target takes `over`'s place (before it). Null when the two fields are from different objects.
 */
export function keyboardWhere(rows: LayoutRow[], active: string, over: string): DropWhere | null {
  if (active === over || layoutScope(active) !== layoutScope(over)) return null
  const row = rows.find((r) => r.fields.includes(over))
  if (!row) return null
  const fi = row.fields.indexOf(active)
  return fi >= 0 && fi < row.fields.indexOf(over) ? "after" : "before"
}

/**
 * Before/after affordance from two measured boxes: the dragged box's centre against the middle of
 * the hovered one. Null for the same field or across object levels (the drag is refused).
 */
export function dropSide(active: string, over: string, activeBox: DropBox, overBox: DropBox): "before" | "after" | null {
  if (active === over || layoutScope(active) !== layoutScope(over)) return null
  const ax = activeBox.left + activeBox.width / 2
  const ox = overBox.left + overBox.width / 2
  if (Math.abs(ax - ox) > 1) return ax < ox ? "before" : "after"
  // Stacked boxes: fall back to the vertical centre.
  return activeBox.top + activeBox.height / 2 <= overBox.top + overBox.height / 2 ? "before" : "after"
}
