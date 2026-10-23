import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, pointerWithin, useDraggable, useDroppable, useSensor, useSensors,
  type Announcements, type CollisionDetection, type DragEndEvent, type KeyboardCoordinateGetter, type UniqueIdentifier,
} from "@dnd-kit/core"
import { GripVertical } from "lucide-react"
import { useState, type CSSProperties } from "react"
import { cn } from "@/lib/utils"
import {
  MAX_COLUMNS, addRow, deleteRow, dropIndex, freeCells, moveField, moveRow, setRowCols, spanOf, type LayoutRow,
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

function Tile({ id, span, columns, badges, selected, onSelect, onSpan }: {
  id: string; span: number; columns: number; badges: Badge[]; selected: boolean; onSelect: () => void; onSpan: (n: number) => void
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
          <span className={cn(badges.includes("hidden") && "line-through decoration-muted-foreground/50")}>{id}</span>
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

export function LayoutEditor({ rows, selected, onSelect, onChange, onSpan, ...meta }: LayoutEditorProps) {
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
    if (kind === "f") {
      if (key(over.id) === k) return
      const d = dropIndex(rows, k, key(over.id))
      return onChange(moveField(rows, k, d.row, d.index))
    }
    if (kind === "new") return onChange(moveField(rows, k, rows.length, null))
    onChange(moveField(rows, k, Number(r), null))
  }
  const spanFor = (k: string) => meta.fields?.[k]?.span
  return (
    <DndContext
      sensors={sensors} collisionDetection={collision} accessibility={{ announcements }}
      onDragStart={(e) => setActive(key(e.active.id))} onDragEnd={end} onDragCancel={() => setActive(null)}
    >
      <div aria-label="Form layout" className="space-y-2">
        {rows.map((row, ri) => (
          <RowBlock key={ri} index={ri} row={row} count={rows.length} rows={rows} onChange={onChange}>
            {row.fields.map((k) => (
              <Tile
                key={k} id={k} span={spanOf(spanFor(k), row.columns)} columns={row.columns} badges={badgesFor(k, meta)}
                selected={selected === k} onSelect={() => onSelect(k)} onSpan={(n) => onSpan(k, n)}
              />
            ))}
            {Array.from({ length: freeCells(row, spanFor) }, (_, n) => <Slot key={`slot${n}`} row={ri} n={n} />)}
          </RowBlock>
        ))}
        <NewRow onAdd={() => onChange(addRow(rows))} />
      </div>
      <DragOverlay>
        {active && <div className="rounded-md border bg-card px-3 py-1.5 font-mono text-sm shadow-lg">{active}</div>}
      </DragOverlay>
    </DndContext>
  )
}

function NewRow({ onAdd }: { onAdd: () => void }) {
  const { setNodeRef, isOver } = useCell("new", {})
  return (
    <button
      ref={setNodeRef} type="button" onClick={onAdd}
      className={cn("w-full rounded-lg border border-dashed p-2 text-sm text-muted-foreground hover:border-primary hover:text-primary", isOver && overRing)}
    >
      + Add a row, or drop a field here to give it its own row
    </button>
  )
}

function RowBlock({ index, row, count, rows, onChange, children }: {
  index: number; row: LayoutRow; count: number; rows: LayoutRow[]; onChange: (r: LayoutRow[]) => void; children: React.ReactNode
}) {
  const head = useCell(`r:${index}`, {})
  return (
    <section aria-label={`Row ${index + 1}`} data-row={index} className="space-y-1.5 border-b py-2 last:border-b-0">
      <div ref={head.setNodeRef} className={cn("flex flex-wrap items-center gap-2 rounded text-xs text-muted-foreground", head.isOver && overRing)}>
        <b className="font-medium text-foreground">Row {index + 1}</b>
        <div role="group" aria-label={`Columns in row ${index + 1}`} className="flex gap-0.5">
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
        <button type="button" className="rounded border px-2 disabled:opacity-40" disabled={index === 0} aria-label={`Move row ${index + 1} up`} onClick={() => onChange(moveRow(rows, index, -1))}>↑</button>
        <button type="button" className="rounded border px-2 disabled:opacity-40" disabled={index === count - 1} aria-label={`Move row ${index + 1} down`} onClick={() => onChange(moveRow(rows, index, 1))}>↓</button>
        {row.fields.length === 0 && <button type="button" className="rounded border px-2" onClick={() => onChange(deleteRow(rows, index))}>Remove row</button>}
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${row.columns}, minmax(0, 1fr))` }}>{children}</div>
    </section>
  )
}
