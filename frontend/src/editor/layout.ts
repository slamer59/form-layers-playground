// Pure layout logic for the 2D layout editor (port of the design mock). Rows of N columns, fields in cells.
// Mirrors FormOverlay.layout / FieldOverlay.span on the server. Every function returns a new array.
import type { JsonSchema } from "@/schema-form/types/json-schema"
import { isRecord } from "@/schema-form/utilities/guards"

export type LayoutRow = { columns: number; fields: string[] }
export const MAX_COLUMNS = 4

const clampCols = (n: unknown) => Math.min(Math.max(Number(n) || 1, 1), MAX_COLUMNS)

/** Scope of a field key: the dotted parent path, or null at the form's top level. */
export const layoutScope = (key: string): string | null =>
  key.includes(".") ? key.slice(0, key.lastIndexOf(".")) : null

/** Scope of a row: its first field's scope; undefined for an empty row (it accepts any scope). */
export const rowScope = (row: LayoutRow): string | null | undefined =>
  row.fields.length ? layoutScope(row.fields[0]) : undefined

/** True when `key` may join `row`: filled rows only take fields of their own object level. */
export const accepts = (row: LayoutRow, key: string) =>
  row.fields.length === 0 || layoutScope(key) === layoutScope(row.fields[0])

/** Drop unknown/duplicate/foreign keys, clamp columns, then append unlisted fields one per row. */
export function cleanLayout(layout: LayoutRow[] | undefined, keys: string[]): LayoutRow[] {
  const known = new Set(keys)
  const seen = new Set<string>()
  const out: LayoutRow[] = (layout ?? []).map((r) => {
    const fields: string[] = []
    let scope: string | null = null
    for (const k of r.fields ?? []) {
      if (!known.has(k) || seen.has(k)) continue
      if (fields.length && layoutScope(k) !== scope) continue
      if (!fields.length) scope = layoutScope(k)
      seen.add(k)
      fields.push(k)
    }
    return { columns: clampCols(r.columns), fields }
  })
  for (const k of keys) if (!seen.has(k)) out.push({ columns: 1, fields: [k] })
  return out
}

/**
 * Move `key` to row `ri` before position `idx` of that row (null = end). A row index past the end
 * makes a new row. The target row must be empty or hold fields of the same object level; a row it
 * emptied is removed, and a full target row grows so the field gets its own cell.
 */
export function moveField(rows: LayoutRow[], key: string, ri: number, idx: number | null): LayoutRow[] {
  const next = rows.map((r) => ({ ...r, fields: [...r.fields] }))
  const from = next.find((r) => r.fields.includes(key))
  if (!from) return rows
  const to = ri >= next.length ? undefined : next[ri]
  if (to && !accepts(to, key)) return rows
  const fi = from.fields.indexOf(key)
  if (!to) {
    from.fields.splice(fi, 1)
    next.push({ columns: 1, fields: [key] })
  } else {
    let at = idx ?? to.fields.length
    if (from === to && at > fi) at--
    from.fields.splice(fi, 1)
    to.fields.splice(Math.min(at, to.fields.length), 0, key)
    if (to.fields.length > to.columns) to.columns = Math.min(MAX_COLUMNS, to.fields.length)
  }
  return next.filter((r) => r.fields.length || r !== from)
}

/**
 * Where dropping `active` onto the field `over` lands: after it when moving forward within a row.
 * Null when the two fields belong to different objects (a drag across scopes is refused).
 */
export function dropIndex(rows: LayoutRow[], active: string, over: string): { row: number; index: number } | null {
  const row = rows.findIndex((r) => r.fields.includes(over))
  if (row < 0 || layoutScope(active) !== layoutScope(over)) return null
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
 * A row never holds fields of two objects or a second line of fields: a field from another level, or
 * one that does not fit in `columns` cells (counting spans), moves into a following row of the same
 * width. Run it after anything that can overfill or mix a row: lowering the column count, dropping
 * into a full row, widening a field, or loading a layout from the server.
 */
export function splitOverflow(rows: LayoutRow[], span: (key: string) => number | undefined = () => 1): LayoutRow[] {
  const out: LayoutRow[] = []
  for (const r of rows) {
    if (r.fields.length === 0) { out.push(r); continue }
    let cur: LayoutRow = { columns: r.columns, fields: [] }
    let used = 0
    let scope: string | null = null
    for (const k of r.fields) {
      const w = spanOf(span(k), r.columns)
      const kScope = layoutScope(k)
      if (cur.fields.length && (kScope !== scope || used + w > r.columns)) {
        out.push(cur); cur = { columns: r.columns, fields: [] }; used = 0
      }
      scope = kScope
      cur.fields.push(k)
      used += w
    }
    out.push(cur)
  }
  return out
}

/** `splitOverflow` restricted to rows of one scope: other scopes' rows stay untouched, in place. */
export function splitScopeRows(rows: LayoutRow[], scope: string | null, span: (key: string) => number | undefined): LayoutRow[] {
  return rows.flatMap((row) => (row.fields.length > 0 && layoutScope(row.fields[0]) === scope ? splitOverflow([row], span) : [row]))
}

/**
 * Group a flat layout by sections: top-level rows keep their order, and each scope's rows move
 * directly after the row holding their parent control (`address`, then `payment.card` inside
 * `payment`). Empty rows count as top-level and stay in order. Saved payloads use this order.
 */
export function canonicalLayout(rows: LayoutRow[], sections: Record<string, unknown>): LayoutRow[] {
  const used = new Set<LayoutRow>()
  const out: LayoutRow[] = []
  const emitScope = (scope: string) => {
    for (const row of rows) {
      if (used.has(row) || row.fields.length === 0 || layoutScope(row.fields[0]) !== scope) continue
      used.add(row)
      out.push(row)
      for (const field of row.fields) if (sections[field] !== undefined) emitScope(field)
    }
  }
  for (const row of rows) {
    const top = row.fields.length === 0 || layoutScope(row.fields[0]) === null
    if (!top || used.has(row)) continue
    used.add(row)
    out.push(row)
    for (const field of row.fields) if (sections[field] !== undefined) emitScope(field)
  }
  for (const row of rows) if (!used.has(row)) out.push(row)
  return out
}

/**
 * Swap the whole top-level group of `index` with its neighbouring group. A group is the top-level
 * row plus every nested row grouped under it (recursively, in canonical order); `sections` keeps
 * the grouping identical to what `canonicalLayout` produces. Returns `rows` unchanged at the edges
 * or when `index` is not a top-level row.
 */
export function moveGroup(rows: LayoutRow[], index: number, dir: number, sections: Record<string, unknown>): LayoutRow[] {
  const ordered = canonicalLayout(rows, sections)
  const row = rows[index]
  const isTop = (r: LayoutRow | undefined) =>
    !!r && (r.fields.length === 0 || layoutScope(r.fields[0]) === null)
  if (!row || !isTop(row) || dir === 0) return rows
  const start = ordered.indexOf(row)
  if (start < 0) return rows
  let end = start + 1
  while (end < ordered.length && !isTop(ordered[end])) end++
  if (dir < 0) {
    let prev = start - 1
    while (prev >= 0 && !isTop(ordered[prev])) prev--
    if (prev < 0) return rows
    return [...ordered.slice(0, prev), ...ordered.slice(start, end), ...ordered.slice(prev, start), ...ordered.slice(end)]
  }
  if (end >= ordered.length) return rows
  let nextEnd = end + 1
  while (nextEnd < ordered.length && !isTop(ordered[nextEnd])) nextEnd++
  return [...ordered.slice(0, start), ...ordered.slice(end, nextEnd), ...ordered.slice(start, end), ...ordered.slice(nextEnd)]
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
    if (!accepts(r, k)) continue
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

// --------------------------------------------------------------------------- //
// Defaults: a layout for a form that has none yet. Nested rows carry dotted keys,
// seeded from the branches' x-ui.layout and the uischema's nested detail Controls.
// --------------------------------------------------------------------------- //

export type NestedChildren = Record<string, string[]>

type UiDetail = { type?: string; scope?: string; elements?: UiDetail[]; options?: { detail?: UiDetail; columns?: number } }

/** Dotted keys a uischema declares in Control `options.detail` (nested Controls of a union). */
function detailKeys(uischema: object | undefined): string[] {
  const out: string[] = []
  const walk = (node: UiDetail | undefined) => {
    if (!node) return
    if (node.type === "Control" && node.scope) {
      const key = node.scope.replace(/^#\/properties\//, "").split("/properties/").join(".")
      if (key.includes(".")) out.push(key)
    }
    for (const element of node.elements ?? []) walk(element)
    walk(node.options?.detail)
  }
  walk(uischema as UiDetail | undefined)
  return out
}

const deref = (node: JsonSchema | undefined, defs: Record<string, JsonSchema>): JsonSchema | undefined => {
  let out = node
  const seen = new Set<string>()
  while (out?.$ref) {
    const name = out.$ref.split("/").pop() ?? ""
    if (seen.has(name)) return undefined
    seen.add(name)
    out = defs[name]
  }
  return out
}

/** `anyOf`/`oneOf` with exactly one non-null branch collapses to that branch (Optional objects). */
const stripNull = (node: JsonSchema): JsonSchema => {
  for (const key of ["anyOf", "oneOf"] as const) {
    const nonNull = (node[key] ?? []).filter((branch) => branch.type !== "null")
    if (nonNull.length === 1 && node[key]?.length) {
      const rest = { ...node }
      delete rest[key]
      return { ...rest, ...nonNull[0] }
    }
  }
  return node
}

/** Object schemas a property can hold: $ref resolved from `$defs`, Optional unwrapped, union branches expanded. */
function objectSchemas(prop: JsonSchema | undefined, defs: Record<string, JsonSchema>): JsonSchema[] {
  const node = deref(stripNull(deref(prop, defs) ?? {}), defs)
  if (!node) return []
  const union = node.oneOf ?? node.anyOf
  if (union) return union.filter((branch) => branch.type !== "null").flatMap((branch) => objectSchemas(branch, defs))
  if (node.allOf?.length === 1) return objectSchemas(node.allOf[0], defs)
  return node.properties ? [node] : []
}

/** Object schemas the dotted parent property can hold (every union branch, refs resolved). */
function parentObjects(schema: JsonSchema | undefined, parent: string): JsonSchema[] {
  const defs = schema?.$defs ?? {}
  let objects: JsonSchema[] = schema?.properties ? [schema] : []
  for (const segment of parent.split(".")) {
    objects = objects.flatMap((object) => objectSchemas(object.properties?.[segment], defs))
  }
  return objects
}

/** `x-ui.layout` of a resolved schema node, if it has one. */
function rowsOf(node: JsonSchema): LayoutRow[] | undefined {
  const hints = node["x-ui"]
  const layout = isRecord(hints) ? hints.layout : undefined
  if (!Array.isArray(layout) || layout.length === 0) return undefined
  return layout.filter(isRecord).map((row) => ({
    columns: Number(row.columns) || 1,
    fields: Array.isArray(row.fields) ? row.fields.map(String) : [],
  }))
}

/** First branch's `x-ui.layout` under `parent`, with fields made relative to it (dotted keys). */
function branchRows(schema: JsonSchema | undefined, parent: string): LayoutRow[] {
  for (const object of parentObjects(schema, parent)) {
    const rows = rowsOf(object)
    if (rows) return rows.map((row) => ({ columns: row.columns, fields: row.fields.map((field) => `${parent}.${field}`) }))
  }
  return []
}

/**
 * Layout for a form without a saved one: the uischema's top-level rows, then each nested parent's
 * branch rows inserted under its top-level field, then every remaining key one field per row.
 * `children` maps a dotted parent (`address`, `payment.card`) to its relative leaf names.
 */
export function defaultLayout(
  schema: JsonSchema | undefined, uischema: object | undefined, children: NestedChildren,
): LayoutRow[] {
  const all = Object.fromEntries(Object.entries(children).map(([parent, leaves]) => [parent, [...leaves]]))
  for (const key of detailKeys(uischema)) {
    const parent = layoutScope(key)
    if (parent) {
      const leaf = key.slice(parent.length + 1)
      const leaves = (all[parent] ??= [])
      if (!leaves.includes(leaf)) leaves.push(leaf)
    }
  }
  for (const [parent, leaves] of Object.entries(all)) {
    for (const row of branchRows(schema, parent)) {
      for (const key of row.fields) {
        const leaf = key.slice(parent.length + 1)
        if (!leaves.includes(leaf)) leaves.push(leaf)
      }
    }
  }
  const top = layoutFromUischema(uischema)
  const keys = [
    ...Object.keys(schema?.properties ?? {}),
    ...top.flatMap((row) => row.fields),
    ...Object.entries(all).flatMap(([parent, leaves]) => leaves.map((leaf) => `${parent}.${leaf}`)),
  ]
  const out: LayoutRow[] = []
  for (const row of top) {
    out.push(row)
    const roots = new Set(row.fields)
    for (const [parent, leaves] of Object.entries(all)) {
      if (!roots.has(parent.split(".")[0])) continue
      out.push(...cleanLayout(branchRows(schema, parent), leaves.map((leaf) => `${parent}.${leaf}`)))
    }
  }
  return cleanLayout(out, keys)
}
