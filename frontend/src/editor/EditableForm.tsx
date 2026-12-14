// Edit-mode chrome around ANY renderer, without touching the renderers. In edit mode the form itself
// IS the layout editor: the boxes measured over the rendered fields are dragged (pointer or keyboard),
// the dragged field's real DOM rides along in the DragOverlay, and each row's controls live in the
// header line of its first rendered field (the same chrome line as the grip and Edit pill), so no bar
// ever covers an input. Layout data stays the single `LayoutRow[]` list from `layout.ts` (top-level rows
// plus dotted nested rows); drops go through `realDnd.ts` and are reported with `onLayoutChange`, never
// saved here.
//
// Design choice: absolutely positioned overlay boxes measured from the matched DOM node, NOT data
// attributes set on the renderer's DOM. Reasons: (1) React owns the renderer DOM; attributes/classes we
// add can be wiped or leak when it reconciles, and we would need a MutationObserver that reacts to our
// own mutations; (2) the overlay layer is a sibling of the form, so nothing we draw can change the
// renderer's layout; (3) the same code works for every renderer. Cost: a re-measure on DOM/size changes
// (MutationObserver + ResizeObserver, rAF-throttled, state only updates when a rect really changed).
//
// While enabled the renderer subtree is `inert` (plus pointer-events/select-none fallbacks and a focus
// guard): values cannot be focused, typed into or selected. Every control we add lives outside it.
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors,
  type Announcements, type CollisionDetection, type DragEndEvent, type DragMoveEvent, type DragStartEvent,
  type KeyboardCoordinateGetter, type UniqueIdentifier,
} from "@dnd-kit/core"
import { GripVertical } from "lucide-react"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { buildIndex, keyOfTarget, locateFields } from "./mapField"
import { MAX_COLUMNS, addRow, deleteRow, layoutScope, moveGroup, moveRow, setRowCols, type LayoutRow } from "./layout"
import { dropSide, dropTarget, keyboardWhere, type DropWhere } from "./realDnd"

export type FieldTags = { hidden?: boolean; required?: boolean; dependsOn?: string }
type Box = { key: string; x: number; y: number; w: number; h: number }
type Ghost = { key: string; row: number; x?: number; y?: number; w?: number; h?: number }
type Preview = { over: string | null; where: DropWhere }

const same = (a: Box[], b: Box[]) =>
  a.length === b.length && a.every((r, i) => r.key === b[i].key && r.x === b[i].x && r.y === b[i].y && r.w === b[i].w && r.h === b[i].h)

export type EditableFormProps = {
  schema: { properties?: Record<string, unknown> }
  uischema: unknown
  children: ReactNode
  enabled: boolean
  selected: string | null
  onSelect: (key: string | null) => void
  /** Per-field tags shown in edit mode (hidden / required / depends-on). */
  tags?: Record<string, FieldTags>
  /** Fields the overlay hides: not rendered by the renderer, so they get a ghost box or a strip entry each. */
  hiddenFields?: { key: string; label: string }[]
  /** The single layout list (top-level rows and dotted nested rows). Without it there is no drag editing. */
  rows?: LayoutRow[]
  /** Nested parents rendered as row sections, keyed by dotted path (same map the board uses). */
  sections?: Record<string, { label: string }>
  /** Called with the full next layout after a drop or a row control. */
  onLayoutChange?: (rows: LayoutRow[]) => void
}

const centre = (b: { x: number; y: number; w: number; h: number }) => [b.x + b.w / 2, b.y + b.h / 2] as const

/** Pointer: smallest box under the pointer. Keyboard: the field chosen with the arrow keys. */
const pointerCollision: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  if (!hits.length) return []
  const fields = hits.filter((c) => String(c.id).startsWith("f:"))
  if (fields.length < 2) return fields.length ? fields : hits
  const area = (id: UniqueIdentifier) => {
    const r = args.droppableRects.get(id)
    return r ? r.width * r.height : Number.POSITIVE_INFINITY
  }
  return [...fields].sort((a, b) => area(a.id) - area(b.id))
}

type SchemaNode = {
  type?: string; enum?: unknown[]; format?: string; title?: string; $ref?: string
  "x-ui"?: { variants?: string[] }
  properties?: Record<string, SchemaNode>; oneOf?: SchemaNode[]; anyOf?: SchemaNode[]; allOf?: SchemaNode[]
  $defs?: Record<string, SchemaNode>; definitions?: Record<string, SchemaNode>
}

/** Follow local $refs (guarding against cycles). */
const deref = (node: SchemaNode | undefined, root: SchemaNode): SchemaNode | undefined => {
  let cur = node
  for (let i = 0; cur?.$ref && i < 20; i++) {
    const name = cur.$ref.split("/").pop() ?? ""
    const hit = root.$defs?.[name] ?? root.definitions?.[name]
    if (!hit) break
    cur = { ...hit, ...cur }
    delete cur.$ref
  }
  return cur
}

/** Schema node at a dotted key, through $refs and union branches (for a ghost field's control preview). */
const propertyNode = (root: SchemaNode, key: string): SchemaNode | undefined => {
  let nodes = [root]
  for (const segment of key.split(".")) {
    const next: SchemaNode[] = []
    for (const n of nodes) {
      const cur = deref(n, root)
      if (!cur) continue
      const own = cur.properties?.[segment]
      if (own) next.push(deref(own, root) ?? own)
      for (const branch of [...(cur.oneOf ?? []), ...(cur.anyOf ?? []), ...(cur.allOf ?? [])]) {
        const child = deref(branch, root)?.properties?.[segment]
        if (child) next.push(deref(child, root) ?? child)
      }
    }
    if (!next.length) return undefined
    nodes = next
  }
  return nodes[0]
}

const fieldKey = (id: UniqueIdentifier) => String(id).slice(2)
const scopeOfRow = (row: LayoutRow): string | null => (row.fields.length ? layoutScope(row.fields[0]) : null)

/** Detach a copy of a rendered field so the drag image keeps its live values. */
function cloneField(el: HTMLElement): { node: HTMLElement; width: number; height: number } {
  const r = el.getBoundingClientRect()
  const copy = el.cloneNode(true) as HTMLElement
  copy.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"))
  copy.querySelectorAll("[for]").forEach((n) => n.removeAttribute("for"))
  copy.querySelectorAll("[aria-labelledby],[aria-describedby]").forEach((n) => {
    n.removeAttribute("aria-labelledby")
    n.removeAttribute("aria-describedby")
  })
  const from = el.querySelectorAll("input,textarea,select")
  const to = copy.querySelectorAll("input,textarea,select")
  from.forEach((n, i) => {
    const m = to[i]
    if (n instanceof HTMLInputElement && m instanceof HTMLInputElement) { m.value = n.value; m.checked = n.checked }
    else if (n instanceof HTMLTextAreaElement && m instanceof HTMLTextAreaElement) m.value = n.value
    else if (n instanceof HTMLSelectElement && m instanceof HTMLSelectElement) m.selectedIndex = n.selectedIndex
  })
  copy.style.width = `${Math.round(r.width)}px`
  copy.style.pointerEvents = "none"
  return { node: copy, width: Math.round(r.width), height: Math.round(r.height) }
}

export function EditableForm({
  schema, uischema, children, enabled, selected, onSelect, tags = {}, hiddenFields = [],
  rows, sections, onLayoutChange,
}: EditableFormProps) {
  const idx = useMemo(() => buildIndex(schema, uischema), [schema, uischema])
  const content = useRef<HTMLDivElement>(null)
  const fields = useRef(new Map<string, HTMLElement>())
  const [boxes, setBoxes] = useState<Box[]>([])
  const [hover, setHover] = useState<string | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const [dragClone, setDragClone] = useState<HTMLElement | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const keyboard = useRef(false)
  const dragEnabled = enabled && rows !== undefined && onLayoutChange !== undefined

  const measure = useCallback(() => {
    const root = content.current
    if (!root || !enabled) { fields.current = new Map(); setBoxes((b) => (b.length ? [] : b)); return }
    fields.current = locateFields(root, idx)
    const o = root.getBoundingClientRect()
    const next: Box[] = []
    for (const [key, el] of fields.current) {
      const r = el.getBoundingClientRect()
      if (r.width < 4 || r.height < 4) continue
      next.push({ key, x: Math.round(r.left - o.left), y: Math.round(r.top - o.top), w: Math.round(r.width), h: Math.round(r.height) })
    }
    setBoxes((prev) => (same(prev, next) ? prev : next))
  }, [enabled, idx])

  useLayoutEffect(measure, [measure, children])
  useEffect(() => {
    const root = content.current
    if (!root || !enabled) return
    let raf = 0
    const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure) }
    const mo = new MutationObserver(schedule)
    mo.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "style", "hidden", "data-state", "open"] })
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule)
    ro?.observe(root)
    window.addEventListener("resize", schedule)
    return () => { cancelAnimationFrame(raf); mo.disconnect(); ro?.disconnect(); window.removeEventListener("resize", schedule) }
  }, [enabled, measure])

  // Esc deselects (unless a popup/select already used the key).
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) onSelect(null) }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [enabled, onSelect])

  const boxAt = useMemo(() => new Map(boxes.map((b) => [b.key, b])), [boxes])
  // Keyboard drags keep their own target: dnd-kit's keyboard rect does not follow the field boxes.
  const target = useRef<string | null>(null)
  const collision = useMemo<CollisionDetection>(() => (args) => {
    if (!pointerWithin(args).length) {
      const id = target.current ? `f:${target.current}` : null
      return id && id !== String(args.active.id) ? [{ id }] : []
    }
    return pointerCollision(args)
  }, [])
  const keyboardTarget: KeyboardCoordinateGetter = useCallback((event, { active }) => {
    const dir = ({ ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] } as Record<string, [number, number]>)[event.code]
    if (!dir) return undefined
    event.preventDefault()
    const activeKey = fieldKey(active)
    const fromKey = target.current ?? activeKey
    const from = boxAt.get(fromKey)
    if (!from) return undefined
    const [cx, cy] = centre(from)
    let best: Box | null = null
    let score = Number.POSITIVE_INFINITY
    for (const b of boxes) {
      if (b.key === activeKey || b.key === fromKey) continue
      const [bx, by] = centre(b)
      const dx = bx - cx
      const dy = by - cy
      const along = dx * dir[0] + dy * dir[1]
      if (along <= 1) continue
      const next = along + 4 * Math.abs(dir[0] ? dy : dx)
      if (next < score) { best = b; score = next }
    }
    if (!best) return undefined
    target.current = best.key
    const a = boxAt.get(activeKey)
    return { x: best.x + (a ? (best.w - a.w) / 2 : 0), y: best.y + (a ? (best.h - a.h) / 2 : 0) }
  }, [boxes, boxAt])
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardTarget }),
  )

  /** Where a drop currently sits, from the hovered droppable and the drag's running delta. */
  const locateDrop = (activeId: UniqueIdentifier, overId: UniqueIdentifier, delta: { x: number; y: number }): Preview | null => {
    if (!rows) return null
    const over = String(overId)
    if (over === "bg") return { over: null, where: "row" }
    if (!over.startsWith("f:")) return null
    const k = fieldKey(activeId)
    const overKey = over.slice(2)
    const where = keyboard.current ? keyboardWhere(rows, k, overKey) : (() => {
      const a = boxAt.get(k)
      const o = boxAt.get(overKey)
      return a && o ? dropSide(k, overKey, { left: a.x + delta.x, top: a.y + delta.y, width: a.w, height: a.h }, { left: o.x, top: o.y, width: o.w, height: o.h }) : null
    })()
    return where ? { over: overKey, where } : null
  }

  const whereLabel = (id: UniqueIdentifier) => (String(id) === "bg" ? "the form background" : `the box of ${fieldKey(id)}`)
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${fieldKey(active.id)}. Use the arrow keys to choose a field, space to drop, escape to cancel.`,
    onDragOver: ({ active, over }) => (over ? `${fieldKey(active.id)} is over ${whereLabel(over.id)}.` : `${fieldKey(active.id)} is not over a field.`),
    onDragEnd: ({ active, over }) => (over ? `Dropped ${fieldKey(active.id)} on ${whereLabel(over.id)}.` : `Dropped ${fieldKey(active.id)}; layout unchanged.`),
    onDragCancel: ({ active }) => `Cancelled; ${fieldKey(active.id)} stays where it was.`,
  }
  const start = ({ active, activatorEvent }: DragStartEvent) => {
    const key = fieldKey(active.id)
    keyboard.current = activatorEvent?.type === "keydown"
    target.current = keyboard.current ? key : null
    setActive(key)
    setPreview(null)
    const el = fields.current.get(key) ?? document.querySelector<HTMLElement>(`[data-not-rendered="${key}"]`)
    setDragClone(el ? cloneField(el).node : null)
  }
  const move = ({ active, over, delta }: DragMoveEvent) => {
    const next = over ? locateDrop(active.id, over.id, delta) : null
    setPreview((p) => (p?.over === next?.over && p?.where === next?.where ? p : next))
  }
  const end = ({ active, over, delta }: DragEndEvent) => {
    setActive(null)
    target.current = null
    setPreview(null)
    setDragClone(null)
    if (!dragEnabled || !rows || !onLayoutChange || !over) return
    const drop = locateDrop(active.id, over.id, delta)
    if (!drop) return
    const overKey = drop.over === null ? null : drop.over
    const next = dropTarget({ rows, active: fieldKey(active.id), over: overKey, where: drop.where, sections })
    if (next) onLayoutChange(next)
  }
  const cancel = () => { target.current = null; setActive(null); setPreview(null); setDragClone(null) }
  const bg = useDroppable({ id: "bg", disabled: !dragEnabled })

  const keyAt = (e: { target: EventTarget }) => (e.target instanceof Element ? keyOfTarget(e.target, fields.current) : null)

  const rowGroups = useMemo(() => {
    if (!rows) return []
    return rows.map((row, index) => ({
      row, index, scope: scopeOfRow(row),
      boxes: row.fields.flatMap((key) => { const b = boxAt.get(key); return b ? [b] : [] }),
    }))
  }, [rows, boxAt])
  const grouped = !!sections && Object.keys(sections).length > 0
  const numbered = rowGroups.map((g) => {
    const siblings = rowGroups.filter((s) => s.scope === g.scope)
    const local = siblings.indexOf(g)
    return {
      ...g, local,
      label: grouped && g.scope ? `${g.scope} · ${local + 1}` : `Row ${local + 1}`,
      canUp: local > 0, canDown: local < siblings.length - 1,
    }
  })
  // Empty rows get a plain bar below the form (removable).
  const empty = numbered.filter((g) => g.boxes.length === 0 && g.row.fields.length === 0)
  // Each row's controls ride in the header of its first rendered field, so they sit above the input.
  const rowOfKey = new Map<string, number>()
  rows?.forEach((row, i) => row.fields.forEach((key) => rowOfKey.set(key, i)))
  const headerHost = new Map<number, string>()
  for (const g of rowGroups) {
    const first = g.row.fields.find((key) => boxAt.has(key))
    if (first) headerHost.set(g.index, first)
  }
  // Fields the current value does not render (hidden by the overlay, a rule, or a union branch) are still
  // part of the layout: show them as ghost boxes in their row's free cell, or as cards under the form.
  const ghosts = useMemo(() => {
    if (!rows) return []
    const known = new Map<string, Ghost>()
    const measuredKeys = new Set(boxes.map((b) => b.key))
    rows.forEach((row, i) => row.fields.forEach((key) => { if (!measuredKeys.has(key)) known.set(key, { key, row: i }) }))
    return [...known.values()].map((g) => {
      const group = rowGroups[g.row]
      if (!group?.boxes.length) return g
      const left = Math.min(...group.boxes.map((b) => b.x))
      const right = Math.max(...group.boxes.map((b) => b.x + b.w))
      const top = Math.min(...group.boxes.map((b) => b.y))
      const bottom = Math.max(...group.boxes.map((b) => b.y + b.h))
      const cell = (right - left) / Math.max(group.row.columns, 1)
      const slot = group.row.fields.indexOf(g.key)
      return { ...g, x: left + slot * cell, y: top, w: Math.max(cell - 8, 40), h: bottom - top }
    })
  }, [rows, boxes, rowGroups])
  const previewBox = preview?.over ? boxAt.get(preview.over) : undefined

  const apply = (next: LayoutRow[]) => {
    if (!rows || !onLayoutChange || next === rows) return
    onLayoutChange(next)
  }
  const moveBy = (index: number, scope: string | null, dir: number) => {
    if (!rows) return
    apply(grouped && scope === null ? moveGroup(rows, index, dir, sections ?? {}) : moveRow(rows, index, dir))
  }

  return (
    <div>
      {enabled && hiddenFields.some((f) => !ghosts.some((g) => g.key === f.key)) && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-dashed bg-muted/40 p-2 text-sm" data-testid="hidden-fields">
          <span className="font-medium text-muted-foreground">Hidden fields</span>
          {hiddenFields.filter((f) => !ghosts.some((g) => g.key === f.key)).map((f) => (
            <span key={f.key} className={cn("inline-flex items-center gap-2 rounded-md border bg-background py-0.5 pl-2 pr-0.5", selected === f.key && "border-primary ring-1 ring-primary/60")}>
              <span className="font-mono text-xs">{f.label}</span>
              <Button size="xs" variant={selected === f.key ? "default" : "outline"} aria-label={`Edit ${f.label}`} onClick={() => onSelect(f.key)}>Edit</Button>
            </span>
          ))}
        </div>
      )}
      <div className="relative" data-editable-form={enabled || undefined} onMouseLeave={enabled ? () => setHover(null) : undefined}>
        <div
          ref={content} data-testid="editable-content"
          inert={enabled || undefined}
          style={enabled ? { pointerEvents: "none", userSelect: "none" } : undefined}
          onFocusCapture={enabled ? (e) => { if (e.target instanceof HTMLElement) e.target.blur() } : undefined}
          onClickCapture={enabled ? (e) => onSelect(keyAt(e)) : undefined}
          onMouseOverCapture={enabled ? (e) => { const k = keyAt(e); setHover((h) => (h === k ? h : k)) } : undefined}
        >
          {children}
        </div>
        {enabled && (
          <DndContext
            sensors={sensors} collisionDetection={collision} accessibility={{ announcements }}
            onDragStart={start} onDragMove={move} onDragOver={move} onDragEnd={end} onDragCancel={cancel}
          >
            <div
              aria-hidden={false} className="pointer-events-none absolute inset-0 z-10" data-testid="edit-overlay"
              data-drop-over={preview?.over ?? undefined} data-drop-where={preview?.where}
            >
              <div
                ref={bg.setNodeRef} data-testid="edit-background"
                onClick={() => onSelect(null)}
                className={cn("pointer-events-auto absolute inset-0 rounded-md", bg.isOver && "ring-2 ring-inset ring-primary/60")}
              />
              {boxes.map((b) => {
                const ri = rowOfKey.get(b.key)
                const host = ri !== undefined && headerHost.get(ri) === b.key ? numbered[ri] : undefined
                return (
                  <FieldBox
                    key={b.key} box={b} draggable={dragEnabled} selected={b.key === selected} hot={b.key === hover}
                    tag={tags[b.key]} variants={propertyNode(schema as SchemaNode, b.key)?.["x-ui"]?.variants}
                    onSelect={onSelect} onHover={setHover}
                    toolbar={dragEnabled && host ? (
                      <RowControls
                        label={host.label} row={host.row} canUp={host.canUp} canDown={host.canDown}
                        active={host.row.fields.some((k) => k === hover || k === selected)}
                        onCols={(n) => apply(setRowCols(rows ?? [], host.index, n))}
                        onMove={(dir) => moveBy(host.index, host.scope, dir)}
                      />
                    ) : undefined}
                  />
                )
              })}
              {ghosts.filter((g) => g.x !== undefined).map((g) => (
                <div
                  key={g.key} data-field-box={g.key} data-hidden-placeholder={g.key}
                  onMouseEnter={() => setHover(g.key)} onClick={() => onSelect(g.key)}
                  className={cn("pointer-events-auto absolute flex items-center justify-center rounded-md border border-dashed border-border/70 bg-muted/40",
                    hover === g.key && "border-primary", selected === g.key && "border-solid border-primary ring-1 ring-primary/60")}
                  style={{ left: (g.x ?? 0) - 4, top: (g.y ?? 0) - 4, width: (g.w ?? 0) + 8, height: (g.h ?? 0) + 8 }}
                >
                  <span className="truncate px-2 font-mono text-[11px] text-muted-foreground">{g.key}</span>
                  <div className="absolute -top-2.5 right-2 flex items-center gap-1 text-[11px] leading-none">
                    <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-muted-foreground">hidden</span>
                    {tags[g.key]?.required && <span className="rounded-full bg-destructive/10 px-2 py-0.5 font-mono text-destructive-ink">required</span>}
                    <button
                      type="button" aria-label={`Edit ${g.key}`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => { e.stopPropagation(); onSelect(g.key) }}
                      className={cn("rounded-full bg-primary px-2 py-0.5 font-mono text-primary-foreground",
                        selected === g.key || hover === g.key ? "inline-block" : "sr-only focus-visible:not-sr-only focus-visible:inline-block")}
                    >Edit</button>
                  </div>
                </div>
              ))}
              {previewBox && preview && preview.where !== "row" && (
                <div
                  data-drop-preview={preview.where} aria-hidden
                  className="pointer-events-none absolute w-0.5 rounded bg-primary"
                  style={{
                    left: preview.where === "before" ? previewBox.x - 5 : previewBox.x + previewBox.w + 3,
                    top: previewBox.y - 4, height: previewBox.h + 8,
                  }}
                />
              )}
            </div>
            {dragEnabled && ghosts.some((g) => g.x === undefined) && (
              <div className="mt-2 space-y-1" data-testid="not-rendered-fields">
                <p className="text-[11px] text-muted-foreground">Not shown by the current value — still part of the layout</p>
                {ghosts.filter((g) => g.x === undefined).map((g) => (
                  <GhostCard
                    key={g.key} fieldKey={g.key} tag={tags[g.key]} node={propertyNode(schema as SchemaNode, g.key)} draggable={dragEnabled}
                    selected={selected === g.key} hot={hover === g.key} onSelect={onSelect} onHover={setHover}
                  />
                ))}
              </div>
            )}
            {dragEnabled && empty.map((g) => (
              <div key={g.index} className="mt-1">
                <RowControls
                  label={g.label} row={g.row} canUp={g.canUp} canDown={g.canDown} active
                  onCols={(n) => apply(setRowCols(rows ?? [], g.index, n))}
                  onMove={(dir) => moveBy(g.index, g.scope, dir)}
                  onRemove={() => apply(deleteRow(rows ?? [], g.index))}
                />
              </div>
            ))}
            <DragOverlay>
              {active && (
                <div
                  className="pointer-events-none overflow-hidden rounded-md border border-primary/60 bg-card opacity-90 shadow-lg"
                  style={{ width: dragClone?.style.width || undefined }}
                >
                  <div
                    ref={(n) => { if (n && dragClone) n.replaceChildren(dragClone) }}
                    className="pointer-events-none"
                  />
                  {!dragClone && <div className="px-3 py-1.5 font-mono text-sm">{active}</div>}
                </div>
              )}
            </DragOverlay>
          </DndContext>
        )}
      </div>
      {dragEnabled && (
        <button
          type="button"
          onClick={() => onLayoutChange(addRow(rows ?? []))}
          className="mt-2 w-full rounded-lg border border-dashed border-input bg-background p-1.5 text-xs text-muted-foreground hover:border-primary hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
        >
          + Add row
        </button>
      )}
    </div>
  )
}

function FieldBox({ box, draggable, selected, hot, tag, variants, toolbar, onSelect, onHover }: {
  box: Box; draggable: boolean; selected: boolean; hot: boolean; tag?: FieldTags; variants?: string[]; toolbar?: ReactNode
  onSelect: (key: string) => void; onHover: (key: string | null) => void
}) {
  const drag = useDraggable({ id: `f:${box.key}`, disabled: !draggable })
  const drop = useDroppable({ id: `f:${box.key}`, disabled: !draggable })
  const shown = selected || hot
  return (
    <div
      ref={(n) => { drag.setNodeRef(n); drop.setNodeRef(n) }}
      data-field-box={box.key} data-selected={selected || undefined}
      onMouseEnter={() => onHover(box.key)} onClick={() => onSelect(box.key)}
      {...drag.listeners}
      className={cn(
        "pointer-events-auto absolute rounded-md border border-dashed border-border/70 transition-colors",
        hot && "border-primary",
        // Outline only: a tint here would hide the rendered value (and every nested field of a parent box).
        selected && "border-solid border-primary ring-1 ring-primary/60",
        drag.isDragging && "opacity-40",
      )}
      style={{ left: box.x - 4, top: box.y - 4, width: box.w + 8, height: box.h + 8 }}
    >
      <div className="absolute -top-2.5 right-2 flex items-center gap-1 text-[11px] leading-none">
        {toolbar}
        {draggable && (
          <button
            type="button" ref={drag.setActivatorNodeRef} {...drag.attributes} aria-label={`Move ${box.key}`}
            className={cn(
              "pointer-events-auto cursor-grab touch-none rounded-full bg-background p-0.5 text-muted-foreground ring-1 ring-border",
              shown ? "inline-flex" : "sr-only focus-visible:not-sr-only focus-visible:inline-flex",
            )}
          >
            <GripVertical className="size-3" aria-hidden />
          </button>
        )}
        {variants && variants.length > 0 && (
          <span className="rounded-full border border-border px-2 py-0.5 font-mono text-muted-foreground" title={`Belongs to ${variants.join(", ")}`}>
            {variants.join(" · ")}
          </span>
        )}
        {tag?.hidden && <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-muted-foreground">hidden</span>}
        {tag?.required && <span className="rounded-full bg-destructive/10 px-2 py-0.5 font-mono text-destructive-ink">required</span>}
        {tag?.dependsOn && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-amber-800 dark:bg-amber-950 dark:text-amber-300">{tag.dependsOn}</span>}
        <button
          type="button" aria-label={`Edit ${box.key}`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onSelect(box.key) }}
          className={cn(
            "pointer-events-auto rounded-full bg-primary px-2 py-0.5 font-mono text-primary-foreground",
            shown ? "inline-block" : "sr-only focus-visible:not-sr-only focus-visible:inline-block",
          )}
        >
          Edit
        </button>
      </div>
    </div>
  )
}

/** Row controls live in the first field's header line and stay visible: they are how the row is managed. */
function RowControls({ label, row, active, canUp, canDown, onCols, onMove, onRemove }: {
  label: string; row: LayoutRow; active: boolean; canUp: boolean; canDown: boolean
  onCols: (n: number) => void; onMove: (dir: number) => void; onRemove?: () => void
}) {
  const chip = "rounded border border-border bg-background px-1 py-0 text-foreground hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-40"
  return (
    <div
      role="region" aria-label={label} data-row-toolbar={label}
      onPointerDown={(e) => e.stopPropagation()}
      className={cn(
        "pointer-events-auto z-10 flex shrink-0 items-center gap-1 rounded-md border border-border bg-background/95 px-1 py-0.5 text-[10px] text-foreground shadow-sm",
        active && "border-primary",
      )}
    >
      <b className="font-medium whitespace-nowrap">{label}</b>
      <div role="group" aria-label={`Columns in ${label.toLowerCase()}`} className="flex gap-0.5">
        {Array.from({ length: MAX_COLUMNS }, (_, i) => i + 1).map((n) => (
          <button
            key={n} type="button" aria-pressed={n === row.columns} onClick={() => onCols(n)}
            className={cn(chip, n === row.columns && "border-primary bg-primary text-primary-foreground hover:bg-primary")}
          >{n}</button>
        ))}
      </div>
      <button type="button" aria-label={`Move ${label.toLowerCase()} up`} disabled={!canUp} onClick={() => onMove(-1)} className={chip}>↑</button>
      <button type="button" aria-label={`Move ${label.toLowerCase()} down`} disabled={!canDown} onClick={() => onMove(1)} className={chip}>↓</button>
      {onRemove && (
        <button type="button" aria-label={`Remove ${label.toLowerCase()}`} onClick={onRemove} className={chip}>Remove</button>
      )}
    </div>
  )
}


/** A layout field the current value does not render: visible, selectable and draggable all the same. */
function GhostCard({ fieldKey: key, tag, node, draggable, selected, hot, onSelect, onHover }: {
  fieldKey: string; tag?: FieldTags; node?: SchemaNode; draggable: boolean; selected: boolean; hot: boolean
  onSelect: (key: string) => void; onHover: (key: string | null) => void
}) {
  const drag = useDraggable({ id: `f:${key}`, disabled: !draggable })
  return (
    <div
      ref={drag.setNodeRef} data-field-box={key} data-not-rendered={key}
      onMouseEnter={() => onHover(key)} onClick={() => onSelect(key)} {...drag.listeners}
      className={cn(
        "pointer-events-auto flex items-center gap-1.5 rounded-md border border-dashed border-border/70 bg-muted/30 px-2 py-1 text-[11px]",
        hot && "border-primary", selected && "border-solid border-primary ring-1 ring-primary/60",
      )}
    >
      {draggable && (
        <button
          type="button" ref={drag.setActivatorNodeRef} {...drag.attributes} aria-label={`Move ${key}`}
          className="pointer-events-auto cursor-grab touch-none rounded p-0.5 text-muted-foreground hover:bg-muted"
        >
          <GripVertical className="size-3" aria-hidden />
        </button>
      )}
      <span className="truncate font-mono text-muted-foreground">{key}</span>
      <GhostControl node={node} />
      {tag?.hidden && <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-muted-foreground">hidden</span>}
      {tag?.required && <span className="rounded-full bg-destructive/10 px-2 py-0.5 font-mono text-destructive-ink">required</span>}
      <span className="flex-1" />
      <button
        type="button" aria-label={`Edit ${key}`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); onSelect(key) }}
        className="pointer-events-auto rounded-full bg-primary px-2 py-0.5 font-mono text-primary-foreground"
      >Edit</button>
    </div>
  )
}


/** A real (disabled) control matching the field's schema, so a ghost looks like the field it stands for. */
function GhostControl({ node }: { node?: SchemaNode }) {
  const cls = "h-5 min-w-16 max-w-32 rounded border border-border bg-background px-1 text-[10px] text-muted-foreground disabled:opacity-100"
  const choices = Array.isArray(node?.enum) ? node.enum : undefined
  if (node?.type === "boolean") return <input type="checkbox" disabled aria-hidden className="size-3 accent-primary" />
  if (choices) {
    return (
      <select disabled aria-hidden className={cls}>
        <option>{String(choices[0] ?? "")}</option>
      </select>
    )
  }
  const type = node?.type === "integer" || node?.type === "number" ? "number" : node?.format === "date" ? "date" : "text"
  return <input type={type} disabled aria-hidden placeholder={node?.title ?? ""} className={cls} />
}
