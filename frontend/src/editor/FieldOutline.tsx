import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors,
  type Announcements, type DragEndEvent, type DragStartEvent,
} from "@dnd-kit/core"
import {
  SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { GripVertical } from "lucide-react"
import { useState } from "react"
import { cn } from "@/lib/utils"
import { moveField } from "./order"
import type { FieldOverlay } from "./overlay"

export type OutlineRule = { show: string[]; require: string[]; when: { field: string }[] }
export type FieldOutlineProps = {
  /** Every field key in display order, hidden ones included. */
  order: string[]
  fields?: Record<string, FieldOverlay>
  rules?: OutlineRule[]
  /** Keys required in the resolved schema (code + overlay + rules). */
  required?: string[]
  selected: string | null
  onSelect: (key: string) => void
  onReorder: (next: string[]) => void
}

export type Badge = "hidden" | "required" | "overridden" | `depends on ${string}`

/** Small status badges for one row, derived from overlay + resolved schema. */
export function badgesFor(key: string, o: Pick<FieldOutlineProps, "fields" | "rules" | "required">): Badge[] {
  const out: Badge[] = []
  const f = o.fields?.[key]
  if (f?.hidden) out.push("hidden")
  if (o.required?.includes(key) || f?.required) out.push("required")
  const dep = o.rules?.find((r) => r.show.includes(key))
  if (dep) out.push(`depends on ${dep.when.map((w) => w.field).join(", ")}`)
  if (f && Object.keys(f).length) out.push("overridden")
  return out
}

const tone: Record<string, string> = {
  hidden: "bg-muted text-muted-foreground",
  required: "bg-destructive/10 text-destructive",
  overridden: "bg-primary/10 text-primary",
}

function Row({ id, badges, selected, onSelect, overlay = false }: {
  id: string; badges: Badge[]; selected: boolean; onSelect: () => void; overlay?: boolean
}) {
  const s = useSortable({ id, disabled: overlay })
  const style = overlay ? undefined : { transform: CSS.Transform.toString(s.transform), transition: s.transition }
  return (
    <li
      ref={overlay ? undefined : s.setNodeRef} style={style} data-field={overlay ? undefined : id} data-selected={selected || undefined}
      className={cn(
        "flex items-center gap-2 rounded-md border bg-card px-2 py-1.5 text-sm",
        selected && "border-primary ring-1 ring-primary",
        s.isDragging && !overlay && "opacity-40 border-dashed",
        overlay && "shadow-lg",
        badges.includes("hidden") && "opacity-60",
      )}
    >
      <button
        type="button" ref={overlay ? undefined : s.setActivatorNodeRef} {...(overlay ? {} : s.attributes)} {...(overlay ? {} : s.listeners)}
        aria-label={`Reorder ${id}`} className="cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-muted focus-visible:outline focus-visible:outline-2"
      >
        <GripVertical className="size-4" aria-hidden />
      </button>
      <button type="button" onClick={onSelect} aria-pressed={selected} className="flex flex-1 items-center gap-2 text-left">
        <span className={cn("font-mono", badges.includes("hidden") && "line-through decoration-muted-foreground/50")}>{id}</span>
        <span className="ml-auto flex flex-wrap justify-end gap-1">
          {badges.map((b) => (
            <span key={b} className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", tone[b] ?? "bg-accent text-accent-foreground")}>{b}</span>
          ))}
        </span>
      </button>
    </li>
  )
}

export function FieldOutline({ order, selected, onSelect, onReorder, ...meta }: FieldOutlineProps) {
  const [active, setActive] = useState<string | null>(null)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const pos = (id: unknown) => `position ${order.indexOf(String(id)) + 1} of ${order.length}`
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${active.id}, ${pos(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `${active.id} is over ${over.id}, ${pos(over.id)}.` : `${active.id} is no longer over a field.`),
    onDragEnd: ({ active, over }) => (over ? `Dropped ${active.id} at ${pos(over.id)}.` : `Dropped ${active.id}; order unchanged.`),
    onDragCancel: ({ active }) => `Cancelled; ${active.id} returned to ${pos(active.id)}.`,
  }
  const end = ({ active: a, over }: DragEndEvent) => {
    setActive(null)
    if (!over) return
    const next = moveField(order, String(a.id), String(over.id))
    if (next !== order) onReorder(next)
  }
  return (
    <DndContext
      sensors={sensors} collisionDetection={closestCenter} accessibility={{ announcements }}
      onDragStart={(e: DragStartEvent) => setActive(String(e.active.id))} onDragEnd={end} onDragCancel={() => setActive(null)}
    >
      <SortableContext items={order} strategy={verticalListSortingStrategy}>
        <ul aria-label="Field outline" className="space-y-1">
          {order.map((k) => <Row key={k} id={k} badges={badgesFor(k, meta)} selected={selected === k} onSelect={() => onSelect(k)} />)}
        </ul>
      </SortableContext>
      <DragOverlay>
        {active && <ul><Row id={active} badges={badgesFor(active, meta)} selected={false} onSelect={() => {}} overlay /></ul>}
      </DragOverlay>
    </DndContext>
  )
}
