// The Stepper primitives (ui/stepper) wired to a `steps` array, in two layouts:
//  variant="side": vertical bar with title + description, stacks above the form on narrow screens
//  variant="top":  horizontal bar, description as tooltip; steps can be dragged to reorder
import { Stepper, StepperDescription, StepperIndicator, StepperItem, StepperList, StepperSeparator, StepperTitle, StepperTrigger } from "@/components/ui/stepper"
import { SortableStepperItem, SortableStepperList } from "@/components/ui/stepper-sortable"
import { moveStep, type Step, type StepStatus } from "./steps"

export type StepperBarProps = {
  variant?: "side" | "top"
  steps: Step[]
  activeId: string
  onActiveChange: (id: string) => void
  /** Called with the reordered steps. Reordering is off without it. */
  onReorder?: (steps: Step[]) => void
  /** Allow dragging. Default: on for "top", off for "side". Needs onReorder. */
  reorderable?: boolean
  /** Status per step id; missing = "current" for the active step, else "pending". */
  statuses?: Record<string, StepStatus>
  label?: string
  className?: string
  children?: React.ReactNode
}

export function StepperBar({ variant = "side", steps, activeId, onActiveChange, onReorder, reorderable, statuses = {}, label = "Form steps", className, children }: StepperBarProps) {
  const orientation = variant === "side" ? "vertical" : "horizontal"
  const sortable = (reorderable ?? variant === "top") && !!onReorder && steps.length > 1
  const titles = Object.fromEntries(steps.map((s) => [s.id, s.title]))
  const items = steps.map((s, i) => {
    const body = (
      <>
        <StepperTrigger title={variant === "top" ? s.description : undefined}>
          <StepperIndicator>{i + 1}</StepperIndicator>
          <StepperTitle><span className="sr-only">Step {i + 1}: </span>{s.title}</StepperTitle>
        </StepperTrigger>
        {variant === "side" && s.description && <StepperDescription className="hidden md:block">{s.description}</StepperDescription>}
        <StepperSeparator />
      </>
    )
    const state = statuses[s.id]
    return sortable
      ? <SortableStepperItem key={s.id} value={s.id} title={s.title} state={state} disabled={s.disabled} handleTabbable={s.id === activeId}>{body}</SortableStepperItem>
      : <StepperItem key={s.id} value={s.id} state={state} disabled={s.disabled}>{body}</StepperItem>
  })
  return (
    <Stepper value={activeId} onValueChange={onActiveChange} orientation={orientation} className={className}>
      {sortable
        ? <SortableStepperList ids={steps.map((s) => s.id)} titles={titles} orientation={orientation} label={label} onReorder={(a, b) => onReorder!(moveStep(steps, a, b))}>{items}</SortableStepperList>
        : <StepperList label={label}>{items}</StepperList>}
      {children}
    </Stepper>
  )
}
