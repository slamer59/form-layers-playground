"use client"

// Optional drag-to-reorder layer for the Stepper primitives (dnd-kit): pointer, touch and keyboard sensors, a visible
// grip handle per step, a drop indicator and screen reader announcements. Same API as the primitives plus
// `reorderable`/`onReorder` on <SortableStepperList>; use <SortableStepperItem> in place of <StepperItem>.
import {
  DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors,
  type Announcements, type DragEndEvent, type UniqueIdentifier,
} from "@dnd-kit/core"
import { SortableContext, horizontalListSortingStrategy, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { GripVertical } from "lucide-react"
import * as React from "react"
import { cn } from "cn"
import { StepperItem, StepperList } from "./stepper"

type Ctx = { activeIndex: number; reduceMotion: boolean }
const SortCtx = React.createContext<Ctx>({ activeIndex: -1, reduceMotion: false })
const reduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches

/** A StepperList whose items (SortableStepperItem) can be dragged. `ids` are the item values in display order. */
function SortableStepperList({ ids, titles, onReorder, reorderable = true, orientation = "horizontal", children, ...props }: React.ComponentProps<typeof StepperList> & {
  ids: string[]
  /** Human names for the announcements (id -> title). */
  titles?: Record<string, string>
  /** Called with the id moved and the id whose position it takes. */
  onReorder: (from: string, to: string) => void
  reorderable?: boolean
  orientation?: "horizontal" | "vertical"
}) {
  const [drag, setDrag] = React.useState<UniqueIdentifier | null>(null)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  if (!reorderable) return <StepperList {...props}>{children}</StepperList>
  const name = (id: UniqueIdentifier) => titles?.[String(id)] ?? String(id)
  const pos = (id: UniqueIdentifier | undefined) => (id === undefined ? 0 : ids.indexOf(String(id)) + 1)
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up step ${name(active.id)}, position ${pos(active.id)} of ${ids.length}. Use the arrow keys to move it, space to drop, escape to cancel.`,
    onDragOver: ({ active, over }) => (over ? `Step ${name(active.id)} is over position ${pos(over.id)} of ${ids.length}.` : `Step ${name(active.id)} is not over a position.`),
    onDragEnd: ({ active, over }) => (over ? `Dropped step ${name(active.id)} at position ${pos(over.id)} of ${ids.length}.` : `Dropped step ${name(active.id)}; order unchanged.`),
    onDragCancel: ({ active }) => `Cancelled; step ${name(active.id)} stays at position ${pos(active.id)}.`,
  }
  const end = ({ active, over }: DragEndEvent) => {
    setDrag(null)
    if (over && active.id !== over.id) onReorder(String(active.id), String(over.id))
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} accessibility={{ announcements, screenReaderInstructions: { draggable: "To reorder this step, press space. Use the arrow keys to move it, space to drop it, escape to cancel." } }}
      onDragStart={(e) => setDrag(e.active.id)} onDragEnd={end} onDragCancel={() => setDrag(null)}>
      <SortableContext items={ids} strategy={orientation === "vertical" ? verticalListSortingStrategy : horizontalListSortingStrategy}>
        <SortCtx.Provider value={{ activeIndex: drag === null ? -1 : ids.indexOf(String(drag)), reduceMotion: reduced() }}>
          <StepperList {...props}>{children}</StepperList>
        </SortCtx.Provider>
      </SortableContext>
    </DndContext>
  )
}

/** A StepperItem with a grip handle (a real button, "Reorder <title>") and a drop indicator. */
function SortableStepperItem({ value, title, handleTabbable = false, style, className, children, ...props }: React.ComponentProps<typeof StepperItem> & {
  title: string
  /** Roving tabindex: only the handle of the focused step is in the tab order. */
  handleTabbable?: boolean
}) {
  const { activeIndex, reduceMotion } = React.useContext(SortCtx)
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging, isOver, index } = useSortable({ id: value })
  const drop = isOver && !isDragging && activeIndex >= 0 ? (activeIndex < index ? "after" : "before") : null
  return (
    <StepperItem
      value={value} ref={setNodeRef} data-dragging={isDragging || undefined} data-drop={drop ?? undefined}
      style={{ transform: CSS.Transform.toString(transform), transition: reduceMotion ? undefined : transition, ...style }}
      className={cn("data-dragging:z-10 data-dragging:opacity-70", className)} {...props}
    >
      {children}
      <button
        type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} tabIndex={handleTabbable ? 0 : -1}
        aria-label={`Reorder ${title}`} data-slot="stepper-grip"
        className="cursor-grab touch-none rounded-lg p-1 text-muted-foreground outline-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <GripVertical className="size-4" aria-hidden />
      </button>
      {drop && (
        <span aria-hidden data-slot="stepper-drop-indicator" className={cn(
          "pointer-events-none absolute rounded-full bg-primary",
          "group-data-[orientation=vertical]/step:inset-x-0 group-data-[orientation=vertical]/step:h-0.5 group-data-[orientation=horizontal]/step:inset-y-0 group-data-[orientation=horizontal]/step:w-0.5",
          drop === "before" ? "group-data-[orientation=vertical]/step:-top-3 group-data-[orientation=horizontal]/step:-left-1" : "group-data-[orientation=vertical]/step:-bottom-3 group-data-[orientation=horizontal]/step:-right-1",
        )} />
      )}
    </StepperItem>
  )
}

export { SortableStepperItem, SortableStepperList }
