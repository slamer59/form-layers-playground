import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, pointerWithin, useDraggable, useDroppable, useSensor, useSensors,
  type Announcements, type CollisionDetection, type DragEndEvent, type KeyboardCoordinateGetter, type UniqueIdentifier,
} from "@dnd-kit/core"
import { GripVertical } from "lucide-react"
import { Fragment, useState, type CSSProperties } from "react"
import { cn } from "@/lib/utils"
import {
  MAX_COLUMNS, addRow, deleteRow, dropIndex, freeCells, layoutScope, moveField, moveGroup, moveRow, setRowCols, spanOf, type LayoutRow,
} from "./layout"
import type { FieldOverlay } from "./overlay"

export type OutlineRule = { show: string[]; require: string[]; when: { field: string }[] }
export type LayoutEditorProps = {
  rows: LayoutRow[]
  fields?: Record<string, FieldOverlay>
  rules?: OutlineRule[]
  /** Keys required in the resolved schema (code + overlay + rules). */
  required?: string[]
  selected: string | null
  onSelect: (key: string) => void
  /** Called with the full next layout after any drop or row control. */
  onChange: (rows: LayoutRow[]) => void
  onSpan: (key: string, span: number) => void
  /** Nested parents to render as sections under the row holding their control, keyed by dotted path. */
  sections?: Record<string, { label: string }>
}

export type Badge = "hidden" | "required" | "overridden" | `depends on ${string}`

/** Small status badges for one tile, derived from overlay + resolved schema. A bare span is layout, not an override. */
export function badgesFor(key: string, o: Pick<LayoutEditorProps, "fields" | "rules" | "required">): Badge[] {
  const out: Badge[] = []
  const f = o.fields?.[key]
  if (f?.hidden) out.push("hidden")
  if (o.required?.includes(key) || f?.required) out.push("required")
  const dep = o.rules?.find((r) => r.show.includes(key))
  if (dep) out.push(`depends on ${dep.when.map((w) => w.field).join(", ")}`)
  if (f && Object.keys(f).some((k) => k !== "span")) out.push("overridden")
  return out
}

const tone: Record<string, string> = {
  hidden: "bg-muted text-muted-foreground",
  required: "bg-destructive/10 text-destructive-ink",
  overridden: "bg-primary/10 text-primary",
}
const BadgeList = ({ badges }: { badges: Badge[] }) => (
  <span className="flex flex-wrap justify-end gap-1">
    {badges.map((b) => (
      <span key={b} className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", tone[b] ?? "bg-accent text-accent-foreground")}>{b}</span>
    ))}
  </span>
)

const useCell = (id: string, data: Record<string, unknown>) => useDroppable({ id, data })
const overRing = "outline outline-2 outline-primary outline-offset-1"

function Tile({ id, label = id, span, columns, badges, selected, onSelect, onSpan }: {
  id: string; label?: string; span: number; columns: number; badges: Badge[]; selected: boolean; onSelect: () => void; onSpan: (n: number) => void
}) {
  const drag = useDraggable({ id: `f:${id}` })
  const drop = useCell(`f:${id}`, {})
  const style: CSSProperties = span > 1 ? { gridColumn: `span ${span}` } : {}
  return (
    <div
      ref={(n) => { drag.setNodeRef(n); drop.setNodeRef(n) }} style={style} data-field={id} data-selected={selected || undefined}
      className={cn(
        "flex min-w-0 flex-col gap-1 rounded-md border border-input bg-background px-2 py-1.5 text-sm",
        selected && "border-primary ring-1 ring-primary",
        drag.isDragging && "border-dashed opacity-40",
        drop.isOver && !drag.isDragging && overRing,
        // hidden is shown by the badge + strike-through on a grey tile, not by fading (opacity breaks text contrast)
        badges.includes("hidden") && "bg-muted",
      )}
    >
      <div className="flex items-center gap-2">
        <button
          type="button" ref={drag.setActivatorNodeRef} {...drag.attributes} {...drag.listeners} aria-label={`Move ${id}`}
          className="cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-muted focus-visible:outline focus-visible:outline-2"
        >
          <GripVertical className="size-4" aria-hidden />
        </button>
        <button type="button" onClick={onSelect} aria-pressed={selected} className="min-w-0 flex-1 truncate text-left font-mono">
          <span className={cn(badges.includes("hidden") && "line-through decoration-muted-foreground/50")}>{label}</span>
        </button>
      </div>
      {badges.length > 0 && <BadgeList badges={badges} />}
      {selected && columns > 1 && (
        <div role="group" aria-label={`Width of ${id}`} className="flex items-center gap-1 text-xs text-muted-foreground">
          width
          {Array.from({ length: columns }, (_, i) => i + 1).map((n) => (
            <button
              key={n} type="button" aria-pressed={n === span} onClick={() => onSpan(n)}
              className={cn("rounded border px-1.5", n === span && "border-primary bg-primary/10 text-primary")}
            >{n}</button>
          ))}
        </div>
      )}
    </div>
  )
}

function Slot({ row, n }: { row: number; n: number }) {
  const { setNodeRef, isOver } = useCell(`s:${row}:${n}`, {})
  return (
    <div ref={setNodeRef} data-slot className={cn("grid min-h-14 place-items-center rounded-md border border-dashed p-1 text-center text-xs text-muted-foreground", isOver && overRing)}>
      Empty cell
    </div>
  )
}

export const coordinateGetter: KeyboardCoordinateGetter = (event, { context: { active, droppableRects, droppableContainers, collisionRect } }) => {
  const dir = ({ ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] } as Record<string, [number, number]>)[event.code]
  if (!dir) return undefined
  event.preventDefault()
  if (!active || !collisionRect) return undefined
  const cx = collisionRect.left + collisionRect.width / 2
  const cy = collisionRect.top + collisionRect.height / 2
  let best: { x: number; y: number; score: number } | null = null
  for (const c of droppableContainers.getEnabled()) {
    if (c.id === active.id) continue
    const r = droppableRects.get(c.id)
    if (!r) continue
    const dx = r.left + r.width / 2 - cx
    const dy = r.top + r.height / 2 - cy
    const along = dx * dir[0] + dy * dir[1]
    if (along <= 1) continue
    const across = Math.abs(dir[0] ? dy : dx)
    const score = along + 4 * across
    if (!best || score < best.score) best = { x: cx + dx, y: cy + dy, score }
  }
  return best ? { x: best.x - collisionRect.width / 2, y: best.y - collisionRect.height / 2 } : undefined
}

/** Pointer drags hit the cell under the pointer; keyboard drags (no pointer) use the nearest cell centre. */
const collision: CollisionDetection = (args) => {
  const hit = pointerWithin(args)
  return hit.length ? hit : closestCenter(args)
}

export function LayoutEditor({ rows, selected, onSelect, onChange, onSpan, sections, ...meta }: LayoutEditorProps) {
  const [active, setActive] = useState<string | null>(null)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter }),
  )
  const key = (id: UniqueIdentifier) => String(id).slice(2)
  const where = (id: UniqueIdentifier | undefined) => {
    const [kind, r] = String(id ?? "").split(":")
    if (kind === "new") return "a new row"
    if (kind === "f") return `the cell of ${key(id!)}`
    return kind === "s" ? `an empty cell in row ${Number(r) + 1}` : `row ${Number(r) + 1}`
  }
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${key(active.id)}. Use the arrow keys to choose a cell, space to drop, escape to cancel.`,
    onDragOver: ({ active, over }) => (over ? `${key(active.id)} is over ${where(over.id)}.` : `${key(active.id)} is not over a cell.`),
    onDragEnd: ({ active, over }) => (over ? `Dropped ${key(active.id)} on ${where(over.id)}.` : `Dropped ${key(active.id)}; layout unchanged.`),
    onDragCancel: ({ active }) => `Cancelled; ${key(active.id)} stays where it was.`,
  }
  const end = ({ active: a, over }: DragEndEvent) => {
    setActive(null)
    if (!over) return
    const k = key(a.id)
    const [kind, r] = String(over.id).split(":")
    const move = (ri: number, idx: number | null) => {
      const next = moveField(rows, k, ri, idx)
      if (next !== rows) onChange(next)
    }
    if (kind === "f") {
      if (key(over.id) === k) return
      const d = dropIndex(rows, k, key(over.id))
      if (d) move(d.row, d.index)
      return
    }
    if (kind === "new") return move(rows.length, null)
    move(Number(r), null)
  }
  const spanFor = (k: string) => meta.fields?.[k]?.span
  const scopedRows = (scope: string | null) =>
    rows.flatMap((row, index) => {
      const empty = row.fields.length === 0
      const matches = scope === null ? empty || layoutScope(row.fields[0]) === null : !empty && layoutScope(row.fields[0]) === scope
      return matches ? [{ row, index }] : []
    })
  const rowCells = (row: LayoutRow, index: number, scope: string | null) => (
    <>
      {row.fields.map((k) => (
        <Tile
          key={k} id={k} label={scope && k.startsWith(`${scope}.`) ? k.slice(scope.length + 1) : k}
          span={spanOf(spanFor(k), row.columns)} columns={row.columns} badges={badgesFor(k, meta)}
          selected={selected === k} onSelect={() => onSelect(k)} onSpan={(n) => onSpan(k, n)}
        />
      ))}
      {Array.from({ length: freeCells(row, spanFor) }, (_, n) => <Slot key={`slot${n}`} row={index} n={n} />)}
    </>
  )
  /** Sections whose parent control sits in this row (rows keep full dotted keys). */
  const childScopes = (row: LayoutRow) => row.fields.filter((field) => sections?.[field] !== undefined)
  const grouped = !!sections && Object.keys(sections).length > 0
  const renderRow = (row: LayoutRow, index: number, scope: string | null) => {
    // numbering and the ↓ edge are per scope: top-level rows count over top-level rows only
    const siblings = grouped ? scopedRows(scope) : rows.map((r, i) => ({ row: r, index: i }))
    const local = siblings.findIndex((entry) => entry.index === index)
    const label = grouped && scope ? `${scope} · ${local + 1}` : `Row ${local + 1}`
    const move = (dir: number) => {
      const next = grouped && scope === null ? moveGroup(rows, index, dir, sections) : moveRow(rows, index, dir)
      if (next !== rows) onChange(next)
    }
    return (
      <Fragment key={index}>
        <RowBlock
          index={index} label={label} row={row} rows={rows} onChange={onChange} onMove={move}
          upDisabled={local <= 0} downDisabled={local >= siblings.length - 1}
        >
          {rowCells(row, index, scope)}
        </RowBlock>
        {childScopes(row).map((child) => renderSection(child))}
      </Fragment>
    )
  }
  function renderSection(scope: string): React.ReactNode {
    const info = sections?.[scope]
    if (!info) return null
    const children = scopedRows(scope).filter(({ row }) => row.fields.length > 0 && layoutScope(row.fields[0]) === scope)
    const name = scope.split(".").pop() ?? scope
    return (
      <fieldset key={scope} aria-label={info.label} className="ml-3 space-y-2 rounded-lg border border-dashed border-input p-2">
        <legend className="px-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{info.label}</legend>
        {children.length === 0
          ? <NewRow id={`new:${scope}`} label={`Drop ${/^[aeiou]/i.test(name) ? "an" : "a"} ${name} field here`} />
          : children.map(({ row, index }) => renderRow(row, index, scope))}
      </fieldset>
    )
  }
  return (
    <DndContext
      sensors={sensors} collisionDetection={collision} accessibility={{ announcements }}
      onDragStart={(e) => setActive(key(e.active.id))} onDragEnd={end} onDragCancel={() => setActive(null)}
    >
      <div aria-label="Form layout" className="space-y-2">
        {sections && Object.keys(sections).length > 0
          ? scopedRows(null).map(({ row, index }) => renderRow(row, index, null))
          : rows.map((row, index) => renderRow(row, index, null))}
        <NewRow id="new" label="+ Add a row, or drop a field here to give it its own row" onAdd={() => onChange(addRow(rows))} />
      </div>
      <DragOverlay>
        {active && <div className="rounded-md border bg-card px-3 py-1.5 font-mono text-sm shadow-lg">{active}</div>}
      </DragOverlay>
    </DndContext>
  )
}

function NewRow({ id, label, onAdd }: { id: string; label: string; onAdd?: () => void }) {
  const { setNodeRef, isOver } = useCell(id, {})
  const className = cn("w-full rounded-lg border border-dashed p-2 text-sm text-muted-foreground", isOver && overRing)
  return onAdd
    ? <button ref={setNodeRef} type="button" onClick={onAdd} className={cn(className, "hover:border-primary hover:text-primary")}>{label}</button>
    : <div ref={setNodeRef} className={className}>{label}</div>
}

function RowBlock({ index, label, row, rows, onChange, onMove, upDisabled, downDisabled, children }: {
  index: number; label: string; row: LayoutRow; rows: LayoutRow[]; onChange: (r: LayoutRow[]) => void
  onMove: (dir: number) => void; upDisabled: boolean; downDisabled: boolean; children: React.ReactNode
}) {
  const head = useCell(`r:${index}`, {})
  return (
    <section aria-label={label} data-row={index} className="space-y-1.5 border-b py-2 last:border-b-0">
      <div ref={head.setNodeRef} className={cn("flex flex-wrap items-center gap-2 rounded text-xs text-muted-foreground", head.isOver && overRing)}>
        <b className="font-medium text-foreground">{label}</b>
        <div role="group" aria-label={`Columns in ${label.toLowerCase()}`} className="flex gap-0.5">
          {Array.from({ length: MAX_COLUMNS }, (_, i) => i + 1).map((n) => (
            <button
              key={n} type="button" aria-pressed={n === row.columns} title={`${n} column${n > 1 ? "s" : ""}`}
              onClick={() => onChange(setRowCols(rows, index, n))}
              className={cn("rounded border px-2", n === row.columns && "border-primary bg-primary/10 text-primary")}
            >{n}</button>
          ))}
        </div>
        columns
        <span className="flex-1" />
        <button type="button" className="rounded border px-2 disabled:opacity-40" disabled={upDisabled} aria-label={`Move ${label.toLowerCase()} up`} onClick={() => onMove(-1)}>↑</button>
        <button type="button" className="rounded border px-2 disabled:opacity-40" disabled={downDisabled} aria-label={`Move ${label.toLowerCase()} down`} onClick={() => onMove(1)}>↓</button>
        {row.fields.length === 0 && <button type="button" className="rounded border px-2" onClick={() => onChange(deleteRow(rows, index))}>Remove row</button>}
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${row.columns}, minmax(0, 1fr))` }}>{children}</div>
    </section>
  )
}
