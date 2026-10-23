// Maps DOM nodes rendered by ANY renderer (TanStack, RJSF, JSON Forms) back to a top-level property key,
// without the renderers' cooperation. Only DOM heuristics, all pure over a root element + a FieldIndex.
//
// Signals, strongest first:
//   1. data-field-key / data-testid="jf-<key>"           (explicit hooks; JSON Forms already has jf-<key>)
//   2. id / name  root_<key>[__error|_...]               (RJSF)    and  #/properties/<key>[-..|/..]  (JSON Forms)
//   3. label text (stars stripped) == title/label of one key, and the control that label points at
//      via label[for] / aria-labelledby                   (TanStack uses useId() ids, so this is its only hook)
// Ambiguous labels (same text for two keys) are never used.

type Obj = Record<string, unknown>
export type FieldIndex = { keys: string[]; labels: Map<string, string> }

const norm = (s: string) => s.replace(/\*/g, "").replace(/\s+/g, " ").trim().toLowerCase()

function controlLabels(ui: unknown, out: Map<string, string[]>) {
  const u = ui as Obj | undefined
  if (!u || typeof u !== "object") return
  if (u.type === "Control" && typeof u.scope === "string") {
    const m = /^#\/properties\/([^/]+)$/.exec(u.scope)
    if (m && typeof u.label === "string") out.set(m[1], [...(out.get(m[1]) ?? []), u.label])
  }
  if (Array.isArray(u.elements)) for (const e of u.elements) controlLabels(e, out)
}

export function buildIndex(schema: { properties?: Record<string, unknown> }, uischema?: unknown): FieldIndex {
  const keys = Object.keys(schema.properties ?? {})
  const cands = new Map<string, string[]>()
  controlLabels(uischema, cands)
  const seen = new Map<string, string | null>() // normalised label -> key, null if ambiguous
  const add = (label: unknown, key: string) => {
    if (typeof label !== "string" || !label.trim()) return
    const n = norm(label)
    seen.set(n, seen.has(n) && seen.get(n) !== key ? null : key)
  }
  for (const k of keys) {
    const p = (schema.properties?.[k] ?? {}) as Obj
    add(p.title, k)
    for (const l of cands.get(k) ?? []) add(l, k)
  }
  const labels = new Map<string, string>()
  for (const [l, k] of seen) if (k) labels.set(l, k)
  return { keys, labels }
}

const longest = (keys: string[], rest: string, boundary: RegExp) =>
  keys.filter((k) => rest.startsWith(k) && (rest.length === k.length || boundary.test(rest[k.length]))).sort((a, b) => b.length - a.length)[0] ?? null

/** Key signalled by an id / name string alone (RJSF `root_<key>…`, JSON Forms `#/properties/<key>…`). */
export function keyFromId(id: string | null | undefined, keys: string[]): string | null {
  if (!id) return null
  if (id.startsWith("root_")) return longest(keys, id.slice(5), /[_.]/)
  if (id.startsWith("#/properties/")) return longest(keys, id.slice(13), /[-/]/)
  return null
}

/** Key signalled by one node on its own (no ancestors, no descendants), or null. */
export function keyOfNode(el: Element, idx: FieldIndex): string | null {
  const explicit = el.getAttribute("data-field-key")
  if (explicit && idx.keys.includes(explicit)) return explicit
  const tid = el.getAttribute("data-testid")
  if (tid?.startsWith("jf-")) { const k = longest(idx.keys, tid.slice(3), /[./]/); if (k) return k }
  const byId = keyFromId(el.id, idx.keys) ?? keyFromId(el.getAttribute("name"), idx.keys)
  if (byId) return byId
  if (el.tagName === "LABEL") return idx.labels.get(norm(el.textContent ?? "")) ?? null
  return null
}

/** Elements a label points at (label[for], aria-labelledby). */
const pointedAt = (root: ParentNode, label: Element): Element[] => {
  const out: Element[] = []
  const f = label.getAttribute("for")
  if (f) { const t = (label.ownerDocument).getElementById(f); if (t) out.push(t) }
  if (label.id) out.push(...Array.from(root.querySelectorAll(`[aria-labelledby~="${CSS.escape(label.id)}"]`)))
  return out
}

const lca = (nodes: Element[]): Element => {
  let a: Element = nodes[0]
  for (const n of nodes.slice(1)) while (!a.contains(n)) a = a.parentElement!
  return a
}

/** The wrapper element of every top-level field currently rendered inside root (hidden/zero-size ones skipped). */
export function locateFields(root: Element, idx: FieldIndex): Map<string, HTMLElement> {
  const direct = new Map<string, Element>() // explicit hooks: authoritative wrapper
  const anchors = new Map<string, Element[]>()
  const push = (k: string, e: Element) => { const l = anchors.get(k) ?? []; l.push(e); anchors.set(k, l) }
  for (const el of Array.from(root.querySelectorAll("*"))) {
    if (el.matches('input[type="hidden"]')) continue
    const k = keyOfNode(el, idx)
    if (!k) continue
    if (el.hasAttribute("data-field-key") || el.getAttribute("data-testid")?.startsWith("jf-")) { if (!direct.has(k)) direct.set(k, el); continue }
    push(k, el)
    if (el.tagName === "LABEL") for (const t of pointedAt(root, el)) push(k, t)
  }
  const out = new Map<string, HTMLElement>()
  for (const k of idx.keys) {
    let w: Element | undefined = direct.get(k)
    if (!w && anchors.get(k)?.length) {
      w = lca(anchors.get(k)!)
      if (anchors.get(k)!.length === 1 || w.tagName === "LABEL") w = w.parentElement ?? w // a lone label: its row
    }
    if (!w || w === root || !root.contains(w)) continue
    const h = w as HTMLElement
    out.set(k, h)
  }
  return out
}

/** Which top-level key does this click / hover target belong to? Deepest wrapper that contains it. */
export function keyOfTarget(target: Element, fields: Map<string, HTMLElement>): string | null {
  let best: [string, number] | null = null
  for (const [k, w] of fields) {
    if (!w.contains(target)) continue
    let depth = 0
    for (let p: Element | null = w; p; p = p.parentElement) depth++
    if (!best || depth > best[1]) best = [k, depth]
  }
  return best?.[0] ?? null
}
