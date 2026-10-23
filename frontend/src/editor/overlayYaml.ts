// Serialises an overlay the way it lands in git or the database (same shape as backend/app/forms/overlays/*.yaml).
type Obj = Record<string, unknown>

const scalar = (x: unknown): string =>
  typeof x === "string" ? (/^[\w .-]+$/.test(x) ? x : JSON.stringify(x)) : String(x)
const flowList = (xs: unknown[]) => `[${xs.map(scalar).join(", ")}]`
const flowMap = (o: Obj) =>
  `{${Object.entries(o).map(([k, v]) => `${k}: ${Array.isArray(v) ? flowList(v) : scalar(v)}`).join(", ")}}`

export function overlayToYaml(overlay: Obj): string {
  const lines: string[] = []
  const layout = overlay.layout as { columns: number; fields: string[] }[] | undefined
  const fields = overlay.fields as Record<string, Obj> | undefined
  const rules = overlay.rules as { when: Obj[]; show?: string[]; require?: string[] }[] | undefined
  const order = overlay.order as string[] | undefined

  if (layout?.length) {
    lines.push("layout:  # rows top to bottom, each with its own column count")
    for (const r of layout) lines.push(`  - ${flowMap({ columns: r.columns, fields: r.fields })}`)
  }
  if (fields && Object.keys(fields).length) {
    lines.push("fields:")
    for (const [k, o] of Object.entries(fields)) lines.push(`  ${k}: ${flowMap(o)}`)
  }
  if (order?.length) lines.push(`order: ${flowList(order)}`)
  if (rules?.length) {
    lines.push("rules:")
    for (const r of rules) {
      lines.push(`  - when: [${r.when.map(flowMap).join(", ")}]`)
      if (r.show?.length) lines.push(`    show: ${flowList(r.show)}`)
      if (r.require?.length) lines.push(`    require: ${flowList(r.require)}`)
    }
  }
  return lines.length ? lines.join("\n") : "# no changes: this layer uses the defaults below it"
}
