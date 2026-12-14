"use client"

// shadcn-style Stepper (shadcn ships none): composable primitives, no app logic.
//
//   <Stepper value={id} onValueChange={setId} aria-label="Checkout">
//     <StepperList>
//       <StepperItem value="a" state="complete">
//         <StepperTrigger><StepperIndicator>1</StepperIndicator><StepperTitle>Account</StepperTitle></StepperTrigger>
//         <StepperSeparator />
//       </StepperItem>
//       ...
//     </StepperList>
//     <StepperContent value="a">...</StepperContent>
//   </Stepper>
//
// Semantics: nav > ol > li > button, aria-current="step" on the active trigger, roving tabindex (arrows, Home, End),
// the state (complete, error) is also written as visually hidden text so it never relies on colour alone.
// Drag-to-reorder is an optional layer in ./stepper-sortable.tsx and does not change this API.
import { cva } from "class-variance-authority"
import { AlertCircle, Check } from "lucide-react"
import * as React from "react"
import { cn } from "cn"

export type StepperOrientation = "horizontal" | "vertical"
export type StepperState = "pending" | "current" | "complete" | "error"

type RootCtx = { value: string; onValueChange?: (v: string) => void; orientation: StepperOrientation; roving: string; setFocused: (v: string) => void }
type ItemCtx = { value: string; state: StepperState; current: boolean; disabled: boolean; descriptionId: string; setHasDescription: (b: boolean) => void; hasDescription: boolean }
const RootContext = React.createContext<RootCtx | null>(null)
const ItemContext = React.createContext<ItemCtx | null>(null)

function useRoot() {
  const c = React.useContext(RootContext)
  if (!c) throw new Error("Stepper parts must be used inside <Stepper>")
  return c
}
function useItem() {
  const c = React.useContext(ItemContext)
  if (!c) throw new Error("StepperTrigger, StepperIndicator... must be used inside <StepperItem>")
  return c
}
export const useStepperItem = useItem

const stepperVariants = cva("group/stepper flex w-full", {
  variants: { orientation: { horizontal: "flex-col gap-6", vertical: "flex-col gap-6 md:flex-row md:items-start" } },
  defaultVariants: { orientation: "horizontal" },
})
const listVariants = cva("m-0 flex list-none p-0", {
  variants: { orientation: { horizontal: "flex-wrap items-center gap-y-2", vertical: "w-full flex-col" } },
  defaultVariants: { orientation: "horizontal" },
})
const itemVariants = cva("group/step relative flex min-w-0", {
  variants: { orientation: { horizontal: "flex-1 items-center last:flex-none", vertical: "flex-wrap items-start pb-6 last:pb-0" } },
  defaultVariants: { orientation: "horizontal" },
})
const indicatorVariants = cva(
  "flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-medium motion-safe:transition-colors",
  {
    variants: {
      state: {
        pending: "border-input bg-background text-muted-foreground",
        current: "border-primary bg-primary text-primary-foreground",
        complete: "border-primary bg-background text-primary",
        error: "border-destructive bg-background text-destructive",
      },
    },
    defaultVariants: { state: "pending" },
  },
)
const separatorVariants = cva("shrink-0 bg-border group-data-[state=complete]/step:bg-primary motion-safe:transition-colors group-last/step:hidden", {
  variants: {
    orientation: {
      horizontal: "mx-1 h-0.5 min-w-4 flex-1",
      vertical: "absolute top-[2.75rem] bottom-1 left-[1.25rem] w-0.5 -translate-x-1/2",
    },
  },
  defaultVariants: { orientation: "horizontal" },
})

export const STATE_TEXT: Record<StepperState, string> = { pending: "", current: "", complete: "complete", error: "has errors" }

function Stepper({ value, onValueChange, orientation = "horizontal", className, ...props }: Omit<React.ComponentProps<"div">, "onChange"> & {
  /** Value of the active step. */
  value: string
  onValueChange?: (value: string) => void
  orientation?: StepperOrientation
}) {
  const [focused, setFocused] = React.useState<string | null>(null)
  const ctx = React.useMemo(() => ({ value, onValueChange, orientation, roving: focused ?? value, setFocused }), [value, onValueChange, orientation, focused])
  return (
    <RootContext.Provider value={ctx}>
      <div data-slot="stepper" data-orientation={orientation} className={cn(stepperVariants({ orientation }), className)} {...props} />
    </RootContext.Provider>
  )
}

/** The `nav` landmark (named by `label`) around the ordered list of steps. */
function StepperList({ className, onKeyDown, label = "Steps", ...props }: React.ComponentProps<"ol"> & { label?: string }) {
  const { orientation, setFocused } = useRoot()
  return (
    <nav aria-label={label} data-slot="stepper-nav" className={cn("w-full", orientation === "vertical" && "md:w-64 md:shrink-0")}>
    <ol
      data-slot="stepper-list" data-orientation={orientation} className={cn(listVariants({ orientation }), className)} {...props}
      onKeyDown={(e) => {
        onKeyDown?.(e)
        if (e.defaultPrevented) return
        const t = e.target as HTMLElement
        if (t.dataset.slot !== "stepper-trigger") return // grips and other controls keep their own keys
        const all = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-slot="stepper-trigger"]:not(:disabled)')]
        const at = all.indexOf(t as HTMLButtonElement)
        const to = e.key === "ArrowRight" || e.key === "ArrowDown" ? Math.min(at + 1, all.length - 1)
          : e.key === "ArrowLeft" || e.key === "ArrowUp" ? Math.max(at - 1, 0)
          : e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : -1
        if (to < 0) return
        e.preventDefault()
        setFocused(all[to].dataset.value ?? "")
        all[to].focus()
      }}
    />
    </nav>
  )
}

function StepperItem({ value, state, disabled = false, className, ...props }: React.ComponentProps<"li"> & {
  value: string
  /** Defaults to "current" for the active step, else "pending". An "error" step keeps aria-current when active. */
  state?: StepperState
  disabled?: boolean
}) {
  const root = useRoot()
  const [hasDescription, setHasDescription] = React.useState(false)
  const id = React.useId()
  const current = root.value === value
  const st = state ?? (current ? "current" : "pending")
  const ctx = React.useMemo(() => ({ value, state: st, current, disabled, descriptionId: `${id}-desc`, hasDescription, setHasDescription }), [value, st, current, disabled, id, hasDescription])
  return (
    <ItemContext.Provider value={ctx}>
      <li data-slot="stepper-item" data-state={st} data-orientation={root.orientation} className={cn(itemVariants({ orientation: root.orientation }), className)} {...props} />
    </ItemContext.Provider>
  )
}

function StepperTrigger({ className, children, onClick, onFocus, ...props }: React.ComponentProps<"button">) {
  const root = useRoot()
  const item = useItem()
  return (
    <button
      type="button" data-slot="stepper-trigger" data-state={item.state} data-value={item.value}
      aria-current={item.current ? "step" : undefined} aria-describedby={item.hasDescription ? item.descriptionId : undefined}
      disabled={item.disabled} tabIndex={root.roving === item.value ? 0 : -1}
      className={cn(
        "flex min-w-0 flex-1 items-center gap-3 rounded-xl p-1 text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-50 group-last/step:flex-none",
        className,
      )}
      onClick={(e) => { onClick?.(e); if (!e.defaultPrevented) root.onValueChange?.(item.value) }}
      onFocus={(e) => { onFocus?.(e); root.setFocused(item.value) }}
      {...props}
    >
      {children}
      {STATE_TEXT[item.state] && <span className="sr-only">, {STATE_TEXT[item.state]}</span>}
    </button>
  )
}

/** The numbered circle. Children are the number; complete and error swap it for a check / alert icon. */
function StepperIndicator({ className, children, ...props }: React.ComponentProps<"span">) {
  const { state } = useItem()
  return (
    <span data-slot="stepper-indicator" data-state={state} aria-hidden className={cn(indicatorVariants({ state }), className)} {...props}>
      {state === "complete" ? <Check className="size-4" /> : state === "error" ? <AlertCircle className="size-4" /> : children}
    </span>
  )
}

function StepperTitle({ className, ...props }: React.ComponentProps<"span">) {
  const { state } = useItem()
  return <span data-slot="stepper-title" data-state={state} className={cn("block truncate text-sm font-normal text-foreground data-[state=current]:font-medium data-[state=error]:font-medium data-[state=error]:text-destructive-ink", className)} {...props} />
}

function StepperDescription({ className, ...props }: React.ComponentProps<"p">) {
  const { descriptionId, setHasDescription } = useItem()
  React.useEffect(() => { setHasDescription(true); return () => setHasDescription(false) }, [setHasDescription])
  return <p id={descriptionId} data-slot="stepper-description" className={cn("basis-full pl-[3.25rem] text-xs text-muted-foreground", className)} {...props} />
}

function StepperSeparator({ className, ...props }: React.ComponentProps<"span">) {
  const { orientation } = useRoot()
  return <span aria-hidden data-slot="stepper-separator" data-orientation={orientation} className={cn(separatorVariants({ orientation }), className)} {...props} />
}

/** Rendered only while its step is the active one. */
function StepperContent({ value, className, ...props }: React.ComponentProps<"div"> & { value: string }) {
  const root = useRoot()
  if (root.value !== value) return null
  return <div data-slot="stepper-content" data-state="current" className={cn("min-w-0 flex-1 outline-none", className)} {...props} />
}

export { Stepper, StepperContent, StepperDescription, StepperIndicator, StepperItem, StepperList, StepperSeparator, StepperTitle, StepperTrigger }
