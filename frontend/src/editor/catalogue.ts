// Adapter from GET /api/forms/{form}/fields to the field list the editor shows.
//
// The server keys a field by its path plus the tag of each union branch declaring it
// (`address.FR.cedex`). An overlay is addressed by the branch-free `path` (`address.cedex`), so the
// list deduplicates branches sharing a path and remembers which tags contributed it. The merged
// entry keeps the guard conservative when branches disagree (required in any branch, strictest
// limits, only choices common to every branch).
import type { FieldCapability } from "@/lib/api"

export type CatalogueField = {
  /** Overlay key: the top-level name, or the catalogue `path` for a nested field (`address.cedex`). */
  key: string
  title: string
  entry: FieldCapability
  /** Branch tags that declare this path, in catalogue order (`[]` outside unions). */
  branches: string[]
  /** Every catalogue entry contributing to this key (one per branch). */
  entries: FieldCapability[]
  /** The server's keys for this path (`address`, `address.FR.cedex`, `address.DE.cedex`, …). */
  catalogueKeys: string[]
  /** 0 for a top-level field, 1 for `address.cedex`, … */
  depth: number
}

const intersect = <T,>(lists: T[][]): T[] => {
  if (!lists.length) return []
  const [first, ...rest] = lists
  return first.filter((x) => rest.every((l) => l.includes(x)))
}

/** One representative entry for every branch declaring the same overlay path. */
export function mergeEntry(entries: FieldCapability[]): FieldCapability {
  const first = entries[0]
  if (entries.length === 1) return first
  const minimums = entries.flatMap((e) => (e.limits.minimum == null ? [] : [e.limits.minimum]))
  const maximums = entries.flatMap((e) => (e.limits.maximum == null ? [] : [e.limits.maximum]))
  const bothChoices = entries.every((e) => e.choices != null)
  const widgets = intersect(entries.map((e) => e.widgets))
  const defaultWidgets = new Set(entries.map((e) => e.default_widget))
  return {
    ...first,
    required: entries.some((e) => e.required),
    status: entries.every((e) => e.status === "editable") ? "editable" : "limited",
    widgets,
    default_widget: defaultWidgets.size === 1 ? first.default_widget : null,
    overlay: intersect(entries.map((e) => e.overlay)),
    limits: {
      ...(minimums.length ? { minimum: Math.max(...minimums) } : {}),
      ...(maximums.length ? { maximum: Math.min(...maximums) } : {}),
    },
    choices: bothChoices ? intersect(entries.map((e) => e.choices as unknown[])) : null,
  }
}

/** Every selectable overlay key: top-level fields and nested ones, deduplicated by `path`, in catalogue order. */
export function catalogueFields(fields: Record<string, FieldCapability>): CatalogueField[] {
  const byKey = new Map<string, { title: string; entries: FieldCapability[]; catalogueKeys: string[] }>()
  for (const [catalogueKey, entry] of Object.entries(fields)) {
    const key = entry.path ?? catalogueKey
    const item = byKey.get(key)
    if (item) {
      item.entries.push(entry)
      item.catalogueKeys.push(catalogueKey)
    } else {
      byKey.set(key, { title: entry.title ?? key, entries: [entry], catalogueKeys: [catalogueKey] })
    }
  }
  return [...byKey.entries()].map(([key, { title, entries, catalogueKeys }]) => ({
    key,
    title,
    entry: mergeEntry(entries),
    branches: [...new Set(entries.flatMap((e) => (e.branch ? [e.branch] : [])))],
    entries,
    catalogueKeys,
    depth: key.split(".").length - 1,
  }))
}

/** The catalogue item a selection refers to: its overlay key, or any branch-tagged catalogue key. */
export function findCatalogueField(items: CatalogueField[], key: string): CatalogueField | undefined {
  return items.find((i) => i.key === key)
    ?? items.find((i) => i.catalogueKeys.includes(key))
}

/** Boolean fields usable as a condition for `selected`: same object level, and a shared union branch. */
export function controllersFor(items: CatalogueField[], selected: CatalogueField): CatalogueField[] {
  const parent = selected.entry.parent ?? null
  return items.filter((i) => {
    if (i.key === selected.key || i.entry.type !== "bool") return false
    if ((i.entry.parent ?? null) !== parent) return false
    if (!selected.branches.length || !i.branches.length) return true
    return i.branches.some((b) => selected.branches.includes(b))
  })
}
