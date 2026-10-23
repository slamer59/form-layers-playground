// Pure layout logic for the 2D layout editor (port of the design mock). Rows of N columns, fields in cells.
// Mirrors FormOverlay.layout / FieldOverlay.span on the server. Every function returns a new array.

export type LayoutRow = { columns: number; fields: string[] }
export const MAX_COLUMNS = 4

const clampCols = (n: unknown) => Math.min(Math.max(Number(n) || 1, 1), MAX_COLUMNS)

/** Drop unknown/duplicate keys, clamp columns, then append unlisted fields one per row. */
export function cleanLayout(layout: LayoutRow[] | undefined, keys: string[]): LayoutRow[] {
  const known = new Set(keys)
  const seen = new Set<string>()
  const out: LayoutRow[] = (layout ?? []).map((r) => {
    const fields = (r.fields ?? []).filter((k) => known.has(k) && !seen.has(k) && seen.add(k))
    return { columns: clampCols(r.columns), fields }
  })
  for (const k of keys) if (!seen.has(k)) out.push({ columns: 1, fields: [k] })
  return out
}

/**
 * Move `key` to row `ri` before position `idx` of that row (null = end). A row index past the end
 * makes a new row. The target row grows so the field gets its own cell; a row it emptied is removed.
 */
export function moveField(rows: LayoutRow[], key: string, ri: number, idx: number | null): LayoutRow[] {
  const next = rows.map((r) => ({ ...r, fields: [...r.fields] }))
  const from = next.find((r) => r.fields.includes(key))
  if (!from) return rows
  const fi = from.fields.indexOf(key)
  if (ri >= next.length) {
    from.fields.splice(fi, 1)
    next.push({ columns: 1, fields: [key] })
  } else {
    const to = next[ri]
    let at = idx ?? to.fields.length
    if (from === to && at > fi) at--
    from.fields.splice(fi, 1)
    to.fields.splice(Math.min(at, to.fields.length), 0, key)
    if (to.fields.length > to.columns) to.columns = Math.min(MAX_COLUMNS, to.fields.length)
  }
  return next.filter((r) => r.fields.length || r !== from)
}

/** Where dropping `active` onto the field `over` lands: after it when moving forward within a row. */
export function dropIndex(rows: LayoutRow[], active: string, over: string): { row: number; index: number } {
  const row = rows.findIndex((r) => r.fields.includes(over))
  const r = rows[row]
  const forward = r.fields.includes(active) && r.fields.indexOf(active) < r.fields.indexOf(over)
  return { row, index: r.fields.indexOf(over) + (forward ? 1 : 0) }
}

export const setRowCols = (rows: LayoutRow[], ri: number, n: number): LayoutRow[] =>
  rows.map((r, i) => (i === ri ? { ...r, columns: clampCols(n) } : r))

export function moveRow(rows: LayoutRow[], ri: number, d: number): LayoutRow[] {
  const to = ri + d
  if (to < 0 || to >= rows.length) return rows
  const next = [...rows]
  const [x] = next.splice(ri, 1)
  next.splice(to, 0, x)
  return next
}

/** Only empty rows can be removed; a row with fields is returned unchanged. */
export const deleteRow = (rows: LayoutRow[], ri: number): LayoutRow[] =>
  rows[ri]?.fields.length === 0 ? rows.filter((_, i) => i !== ri) : rows

export const addRow = (rows: LayoutRow[]): LayoutRow[] => [...rows, { columns: 2, fields: [] }]

/** Cells a field covers: its overlay span, at least 1, never more than the row's columns. */
export const spanOf = (span: number | undefined, columns: number) => Math.min(Math.max(Number(span) || 1, 1), columns)

/**
 * A row never holds a second line of fields: whatever does not fit in `columns` cells (counting spans) moves
 * into a following row of the same width. Run it after anything that can overfill a row: lowering the column
 * count, dropping into a full row, widening a field, or loading a layout from the server.
 */
export function splitOverflow(rows: LayoutRow[], span: (key: string) => number | undefined = () => 1): LayoutRow[] {
  const out: LayoutRow[] = []
  for (const r of rows) {
    if (r.fields.length === 0) { out.push(r); continue }
    let cur: LayoutRow = { columns: r.columns, fields: [] }
    let used = 0
    for (const k of r.fields) {
      const w = spanOf(span(k), r.columns)
      if (used + w > r.columns) { out.push(cur); cur = { columns: r.columns, fields: [] }; used = 0 }
      cur.fields.push(k)
      used += w
    }
    out.push(cur)
  }
  return out
}

/** Empty cells to draw at the end of a row (a fully empty row shows all of its cells). */
export function freeCells(row: LayoutRow, span: (key: string) => number | undefined): number {
  const used = row.fields.reduce((n, k) => n + spanOf(span(k), row.columns), 0)
  return used === 0 ? row.columns : (row.columns - (used % row.columns)) % row.columns
}

/** Spans wider than their row would be refused by the server: cap them, and drop span 1 (the default). */
export function fitSpans<F extends { span?: number }>(rows: LayoutRow[], fields: Record<string, F> | undefined): Record<string, F> {
  const out: Record<string, F> = { ...(fields ?? {}) }
  for (const r of rows) for (const k of r.fields) {
    const f = out[k]
    if (!f || f.span === undefined) continue
    const span = spanOf(f.span, r.columns)
    const { span: _drop, ...rest } = f
    if (span > 1) out[k] = { ...rest, span } as F
    else if (Object.keys(rest).length) out[k] = rest as unknown as F
    else delete out[k]
  }
  return out
}

type UiNode = { type?: string; scope?: string; elements?: UiNode[]; options?: { columns?: number } }
/** Rows of a resolved uischema (HorizontalLayout = one row, a bare Control = a 1 column row). Hidden fields are absent. */
export function layoutFromUischema(uischema: object | undefined): LayoutRow[] {
  const ui = uischema as UiNode | undefined
  const names = (n: UiNode): string[] =>
    n.type === "Control" && n.scope ? [n.scope.replace("#/properties/", "")] : (n.elements ?? []).flatMap(names)
  return (ui?.elements ?? []).map((e) => ({
    columns: e.type === "HorizontalLayout" ? clampCols(e.options?.columns ?? e.elements?.length) : 1,
    fields: names(e),
  }))
}
