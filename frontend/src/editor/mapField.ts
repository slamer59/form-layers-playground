// Maps DOM nodes rendered by ANY renderer (TanStack, RJSF, JSON Forms) back to a property key,
// without the renderers' cooperation. Only DOM heuristics, all pure over a root element + a FieldIndex.
//
// Keys are overlay paths: a top-level property (`address`) or a dotted nested one (`address.cedex`),
// exactly the keys the overlay / field catalogue use. Nested keys come from the server uischema:
// a Control's `options.detail.elements` holds the Controls of a discriminated-union branch, with
// fully-qualified scopes (`#/properties/address/properties/cedex`).
//
// Signals, strongest first:
//   1. data-field-key / data-testid="jf-<key>"           (explicit hooks; JSON Forms has jf-<path>)
//   2. id / name  root_<path>[__error|_...]              (RJSF)    and  #/properties/<path>[-..|/..]  (JSON Forms)
//   3. label text (stars stripped) == title/label of one key, and the control that label points at
//      via label[for] / aria-labelledby                   (TanStack uses useId() ids, so this is its only hook)
// A label shared by two keys is only usable when the enclosing top-level field disambiguates it
// (`Unit` under `address` vs under `billing_address`).

type Obj = Record<string, unknown>
export type FieldIndex = {
  /** Every selectable key: top-level properties first, then nested dotted keys, deduplicated. */
  keys: string[]
  /** Top-level keys (no dot): the only ones the layout editor can arrange. */
  top: string[]
  /** Normalised label -> key, only for labels unique in the whole index. */
  labels: Map<string, string>
  /** Normalised label -> every key declaring it (used for scoped resolution). */
  labelKeys: Map<string, string[]>
}

const norm = (s: string) => s.replace(/\*/g, "").replace(/\s+/g, " ").trim().toLowerCase()
const obj = (v: unknown): Obj | undefined => (v && typeof v === "object" ? (v as Obj) : undefined)

/** `#/properties/address/properties/cedex` -> ["address", "cedex"]; "#/properties/name" -> ["name"]. */
function scopePath(scope: string): string[] | null {
  const m = /^#\/properties\/(.+)$/.exec(scope)
  if (!m) return null
  const parts = m[1].split("/properties/").map((p) => {
    try { return decodeURIComponent(p) } catch { return p }
  })
  return parts.every(Boolean) ? parts : null
}

/** Every Control of a uischema, descending layouts and `options.detail` (nested union Controls). */
function eachControl(ui: unknown, fn: (scope: string, label?: string) => void) {
  const u = obj(ui)
  if (!u) return
  if (u.type === "Control" && typeof u.scope === "string") {
    fn(u.scope, typeof u.label === "string" ? u.label : undefined)
  }
  if (Array.isArray(u.elements)) for (const e of u.elements) eachControl(e, fn)
  const opts = obj(u.options)
  if (!opts) return
  if (Array.isArray(opts.elements)) for (const e of opts.elements) eachControl(e, fn)
  if (opts.detail !== undefined) eachControl(opts.detail, fn)
}

/** Inline $refs against the schema root; unknown refs are kept as-is. */
function deref(node: Obj, root: Obj): Obj {
  let cur = node
  for (let guard = 0; typeof cur.$ref === "string" && guard < 20; guard++) {
    const name = String(cur.$ref).split("/").pop() ?? ""
    const target = obj((obj(root.$defs) ?? obj(root.definitions) ?? {})[name])
    if (!target) break
    const { $ref: _ref, ...rest } = cur
    cur = { ...target, ...rest }
  }
  return cur
}

/** Schema nodes at a dotted path, following $refs and oneOf/anyOf/allOf branches. */
function nodesAt(root: Obj, path: string[]): Obj[] {
  const descend = (node: Obj, rest: string[], depth: number): Obj[] => {
    if (depth > 24 || rest.length === 0) return []
    const [head, ...tail] = rest
    const cur = deref(node, root)
    const out: Obj[] = []
    const child = obj(obj(cur.properties)?.[head])
    if (child) out.push(...(tail.length === 0 ? [child] : descend(child, tail, depth + 1)))
    for (const key of ["oneOf", "anyOf", "allOf"] as const) {
      const branches = cur[key]
      if (!Array.isArray(branches)) continue
      for (const b of branches) {
        const branch = obj(b)
        if (branch) out.push(...descend(branch, rest, depth + 1))
      }
    }
    return out
  }
  return descend(root, path, 0)
}

/** Index of every selectable field, top-level and nested, with the labels that point at it. */
export function buildIndex(schema: { properties?: Record<string, unknown> }, uischema?: unknown): FieldIndex {
  const root = schema as Obj
  const top = Object.keys(schema.properties ?? {})
  const nested: string[] = []
  const seen = new Set(top)
  const controlLabels = new Map<string, string[]>()

  eachControl(uischema, (scope, label) => {
    const path = scopePath(scope)
    if (!path) return
    const key = path.join(".")
    if (!seen.has(key)) {
      seen.add(key)
      if (path.length > 1) nested.push(key)
    }
    if (label !== undefined) controlLabels.set(key, [...(controlLabels.get(key) ?? []), label])
  })

  const keys = [...top, ...nested]
  const declared = new Map<string, string[]>() // key -> labels (schema titles + uischema labels)
  const declare = (label: unknown, key: string) => {
    if (typeof label !== "string" || !label.trim()) return
    const list = declared.get(key) ?? []
    if (!list.includes(label)) list.push(label)
    declared.set(key, list)
  }
  for (const key of keys) {
    if (top.includes(key)) declare(obj(obj(schema.properties)?.[key])?.title, key)
    else for (const node of nodesAt(root, key.split("."))) declare(node.title, key)
    for (const label of controlLabels.get(key) ?? []) declare(label, key)
  }

  const byLabel = new Map<string, string[]>()
  const add = (label: string, key: string) => {
    const n = norm(label)
    if (!n) return
    const list = byLabel.get(n) ?? []
    if (!list.includes(key)) list.push(key)
    byLabel.set(n, list)
  }
  for (const [key, labels] of declared) for (const label of labels) add(label, key)

  const labels = new Map<string, string>()
  for (const [label, list] of byLabel) if (list.length === 1) labels.set(label, list[0])
  return { keys, top, labels, labelKeys: byLabel }
}

/** Longest key whose encoded form prefixes `rest` on a path boundary. */
const longest = (keys: string[], rest: string, encode: (key: string) => string, boundary: RegExp) =>
  keys
    .filter((k) => {
      const f = encode(k)
      return rest.startsWith(f) && (rest.length === f.length || boundary.test(rest[f.length]))
    })
    .sort((a, b) => encode(b).length - encode(a).length)[0] ?? null

/** Key signalled by an id / name string alone (RJSF `root_<path>…`, JSON Forms `#/properties/<path>…`). */
export function keyFromId(id: string | null | undefined, keys: string[]): string | null {
  if (!id) return null
  if (id.startsWith("root_")) return longest(keys, id.slice(5), (k) => k.replace(/\./g, "_"), /[_.]/)
  if (id.startsWith("#/properties/")) return longest(keys, id.slice(13), (k) => k.split(".").join("/properties/"), /[-/]/)
  return null
}

/** Key signalled by the node itself through explicit hooks / ids, ignoring label text. */
function keyOfSignal(el: Element, idx: FieldIndex): string | null {
  const explicit = el.getAttribute("data-field-key")
  if (explicit && idx.keys.includes(explicit)) return explicit
  const tid = el.getAttribute("data-testid")
  if (tid?.startsWith("jf-")) {
    const k = longest(idx.keys, tid.slice(3), (x) => x, /[./]/)
    if (k) return k
  }
  return keyFromId(el.id, idx.keys) ?? keyFromId(el.getAttribute("name"), idx.keys)
}

/** Key signalled by one node on its own (no ancestors, no descendants), or null. */
export function keyOfNode(el: Element, idx: FieldIndex): string | null {
  const signal = keyOfSignal(el, idx)
  if (signal) return signal
  if (el.tagName === "LABEL") return idx.labels.get(norm(el.textContent ?? "")) ?? null
  return null
}

/** Elements a label points at (label[for], aria-labelledby). */
const pointedAt = (root: ParentNode, label: Element): Element[] => {
  const out: Element[] = []
  const f = label.getAttribute("for")
  if (f) { const t = label.ownerDocument.getElementById(f); if (t) out.push(t) }
  if (label.id) out.push(...Array.from(root.querySelectorAll(`[aria-labelledby~="${CSS.escape(label.id)}"]`)))
  return out
}

/**
 * What a label is attached to. Some renderers point `for` at an intermediate tab container instead of
 * the input (TanStack optional values); when that id resolves to nothing, use the first control whose
 * nearest preceding label is this label.
 */
function labelTargets(root: ParentNode, label: Element): Element[] {
  const direct = pointedAt(root, label)
  if (direct.length > 0) return direct
  const labels = Array.from(root.querySelectorAll("label"))
  for (const c of root.querySelectorAll('input:not([type="hidden"]), select, textarea, [role="checkbox"], [role="switch"]')) {
    let prev: Element | null = null
    for (const l of labels) if (l.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING) prev = l
    if (prev === label) return [c]
  }
  return direct
}

const lca = (nodes: Element[]): Element => {
  let a: Element = nodes[0]
  for (const n of nodes.slice(1)) while (!a.contains(n)) a = a.parentElement!
  return a
}

const depthOf = (el: Element): number => {
  let d = 0
  for (let p: Element | null = el; p; p = p.parentElement) d++
  return d
}

type Signals = { direct: Map<string, Element>; anchors: Map<string, Element[][]> }

/**
 * Nodes inside root that signal one of `wanted`, grouped per occurrence: a matching label starts
 * a group, non-label signals that follow join it. Stacked union sections repeat the same label, so
 * each section is its own group and callers can take the first (one box per key).
 */
function collect(root: Element, idx: FieldIndex, wanted: Set<string>, labelKey: (el: Element) => string | null): Signals {
  const direct = new Map<string, Element>()
  const anchors = new Map<string, Element[][]>()
  const current = new Map<string, Element[]>()
  const push = (k: string, g: Element[]) => { const l = anchors.get(k) ?? []; l.push(g); anchors.set(k, l) }
  for (const el of Array.from(root.querySelectorAll("*"))) {
    if (el.matches('input[type="hidden"]')) continue
    let k = keyOfSignal(el, idx)
    if (!k && el.tagName === "LABEL") k = labelKey(el)
    if (!k || !wanted.has(k)) continue
    if (el.hasAttribute("data-field-key") || el.getAttribute("data-testid")?.startsWith("jf-")) {
      if (!direct.has(k)) direct.set(k, el)
      continue
    }
    if (el.tagName === "LABEL") {
      const group = [el, ...labelTargets(root, el)]
      current.set(k, group)
      push(k, group)
      continue
    }
    const group = current.get(k)
    if (group) group.push(el)
    else {
      const g = [el]
      current.set(k, g)
      push(k, g)
    }
  }
  return { direct, anchors }
}

/** One wrapper element per wanted key, from its explicit hook or its first occurrence's row. */
function wrappers(root: Element, wanted: string[], { direct, anchors }: Signals): Map<string, HTMLElement> {
  const out = new Map<string, HTMLElement>()
  for (const k of wanted) {
    let w: Element | undefined = direct.get(k)
    const group = anchors.get(k)?.[0]
    if (!w && group?.length) {
      w = group.length === 1 ? group[0] : lca(group)
      if (group.length === 1 || w.tagName === "LABEL") w = w.parentElement ?? w // a lone label: its row
    }
    if (!w || w === root || !root.contains(w)) continue
    out.set(k, w as HTMLElement)
  }
  return out
}

/**
 * Wrapper element of every rendered field inside root: top-level ones plus the nested Controls of the
 * selected union branch(es). Hidden / not-rendered controls simply have no wrapper.
 */
export function locateFields(root: Element, idx: FieldIndex): Map<string, HTMLElement> {
  const topSet = new Set(idx.top)
  const topFields = wrappers(root, idx.top, collect(root, idx, topSet, (el) => idx.labels.get(norm(el.textContent ?? "")) ?? null))

  const nestedKeys = idx.keys.filter((k) => !topSet.has(k))
  if (nestedKeys.length === 0) return topFields

  // Nested labels are often shared across unions (both branches call their field "Unit"): pick the key
  // whose enclosing top-level field is deepest around the label. A tie stays ambiguous.
  const scopedLabel = (label: Element): string | null => {
    const cands = (idx.labelKeys.get(norm(label.textContent ?? "")) ?? []).filter((k) => !topSet.has(k))
    if (cands.length === 0) return null
    if (cands.length === 1) return cands[0]
    let best: string | null = null
    let bestDepth = -1
    let tie = false
    for (const k of cands) {
      const top = topFields.get(k.split(".")[0])
      const d = top ? depthOf(lca([top, label])) : -1
      if (d > bestDepth) { best = k; bestDepth = d; tie = false }
      else if (d === bestDepth) tie = true
    }
    return tie ? null : best
  }

  const nested = wrappers(root, nestedKeys, collect(root, idx, new Set(nestedKeys), scopedLabel))
  // Nested wrappers live inside their top-level field's wrapper; no key collision, both stay selectable.
  for (const [k, w] of nested) topFields.set(k, w)
  return topFields
}

/** Which key does this click / hover target belong to? Deepest wrapper that contains it. */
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
