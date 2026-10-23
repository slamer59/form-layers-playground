// Demo pages of the Stepper (/stepper/side, /stepper/top), laid out like the shadcn widget pages:
// title, status, note, the component on its own (no form), a Usage block, then the form-bound demo (StepForm).
import { useNavigate, useParams } from "@tanstack/react-router"
import { useEffect, useMemo, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { StepForm, type StepRenderer } from "@/components/stepper/StepForm"
import { StepperBar } from "@/components/stepper/Stepper"
import { splitFields, type Step } from "@/components/stepper/steps"
import { StepperContent } from "@/components/ui/stepper"
import { getSpec, type Spec } from "@/lib/api"

type Variant = "side" | "top"
type Values = Record<string, unknown>

const PLAIN: Step[] = [
  { id: "plan", title: "Plan", description: "Pick a plan", fields: [] },
  { id: "details", title: "Details", description: "Who is it for", fields: [] },
  { id: "pay", title: "Payment", description: "Card or invoice", fields: [] },
  { id: "done", title: "Confirm", description: "Review and finish", fields: [] },
]

const DEMO_FORMS = ["registration", "showcase", "address"] as const
const REGISTRATION_STEPS: Step[] = [
  { id: "account", title: "Account", description: "Who you are", fields: ["name", "email", "age"] },
  { id: "health", title: "Health", description: "Allergies, if any", fields: ["has_allergies", "allergies"] },
  { id: "notes", title: "Notes", description: "Anything else", fields: ["comment"] },
]
const storeKey = (form: string) => `stepper-steps:${form}`
const loadSteps = (form: string): Step[] | null => {
  try { const raw = localStorage.getItem(storeKey(form)); return raw ? (JSON.parse(raw) as Step[]) : null } catch { return null }
}

function defaultSteps(form: string, spec: Spec): Step[] {
  const keys = Object.keys(spec.schema.properties)
  if (form === "registration") return REGISTRATION_STEPS
  return splitFields(keys, Math.min(3, keys.length)).map((fields, i) => ({ id: `part-${i + 1}`, title: `Part ${i + 1}`, description: fields.join(", "), fields }))
}

const USAGE: Record<Variant, string> = {
  side: `<Stepper value={step} onValueChange={setStep} orientation="vertical">
  <StepperList label="Checkout">
    <StepperItem value="plan" state="complete">
      <StepperTrigger>
        <StepperIndicator>1</StepperIndicator>
        <StepperTitle>Plan</StepperTitle>
      </StepperTrigger>
      <StepperDescription>Pick a plan</StepperDescription>
      <StepperSeparator />
    </StepperItem>
    {/* ...one StepperItem per step */}
  </StepperList>
  <StepperContent value="plan">...</StepperContent>
</Stepper>`,
  top: `<Stepper value={step} onValueChange={setStep}>
  <SortableStepperList ids={ids} onReorder={(from, to) => setSteps(arrayMove(...))}>
    <SortableStepperItem value="plan" title="Plan">
      <StepperTrigger title="Pick a plan">
        <StepperIndicator>1</StepperIndicator>
        <StepperTitle>Plan</StepperTitle>
      </StepperTrigger>
      <StepperSeparator />
    </SortableStepperItem>
    {/* ...drag by the grip, or focus it and press space + arrows */}
  </SortableStepperList>
</Stepper>`,
}

const Code = ({ children, label }: { children: string; label: string }) => (
  <pre aria-label={label} tabIndex={0} className="overflow-auto rounded-md bg-muted/50 p-3 font-mono text-xs">{children}</pre>
)

function PlainDemo({ variant }: { variant: Variant }) {
  const [steps, setSteps] = useState(PLAIN)
  const [active, setActive] = useState("plan")
  const at = steps.findIndex((s) => s.id === active)
  const statuses = Object.fromEntries(steps.map((s, i) => [s.id, i < at ? "complete" : i === at ? "current" : "pending"] as const))
  return (
    <StepperBar variant={variant} steps={steps} activeId={active} onActiveChange={setActive} statuses={statuses} label="Demo steps"
      onReorder={setSteps}>
      <StepperContent value={active} className="space-y-3 rounded-lg border bg-card p-4">
        <p className="text-sm text-muted-foreground">Step {at + 1} of {steps.length}</p>
        <h3 className="text-base font-medium">{steps[at]?.title}</h3>
        <p className="text-sm">Static content: no form, no validation.</p>
        <div className="flex gap-2">
          <Button variant="outline" disabled={at <= 0} onClick={() => setActive(steps[at - 1].id)}>Back</Button>
          <Button disabled={at >= steps.length - 1} onClick={() => setActive(steps[at + 1].id)}>Next</Button>
        </div>
      </StepperContent>
    </StepperBar>
  )
}

export function StepperPage() {
  const { variant: raw } = useParams({ strict: false }) as { variant: string }
  const navigate = useNavigate()
  const variant: Variant = raw === "top" ? "top" : "side"
  const [form, setForm] = useState<(typeof DEMO_FORMS)[number]>("registration")
  const [renderer, setRenderer] = useState<StepRenderer>("tanstack")
  const [reorder, setReorder] = useState(false)
  const [spec, setSpec] = useState<Spec | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [steps, setSteps] = useState<Step[]>([])
  const [value, setValue] = useState<Values>({})
  const [submitted, setSubmitted] = useState<Values | null>(null)

  useEffect(() => {
    setSpec(null); setValue({}); setSubmitted(null); setError(null)
    getSpec(form, "sandbox").then((s) => { setSpec(s); setSteps(loadSteps(form) ?? defaultSteps(form, s)) }).catch((e) => setError(e.message))
  }, [form])
  const reorderSteps = (next: Step[]) => {
    setSteps(next)
    try { localStorage.setItem(storeKey(form), JSON.stringify(next)) } catch { /* private mode: order stays in memory */ }
  }
  const valid = useMemo(() => {
    if (!spec) return steps
    const known = new Set(Object.keys(spec.schema.properties))
    return steps.map((s) => ({ ...s, fields: s.fields.filter((k) => known.has(k)) })).filter((s) => s.fields.length > 0 || form === "registration")
  }, [steps, spec, form])

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 p-6">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold tracking-tight">Stepper · {variant === "side" ? "side bar" : "top, draggable"}</h1>
          <Badge>ready</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          {variant === "side"
            ? "Vertical step bar with title and description; it stacks above the content on narrow screens. Dragging is off unless asked for."
            : "Horizontal step bar. Drag a step by its grip (or focus the grip, press space, arrows, space) to reorder; a click still selects."}
          {" "}Not part of shadcn/ui: built from the same primitives, in <code>components/ui/stepper.tsx</code>.
        </p>
      </header>

      <section aria-labelledby="plain" className="space-y-3">
        <h2 id="plain" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Component, on its own</h2>
        <PlainDemo key={variant} variant={variant} />
        <Code label={`Usage, ${variant} variant`}>{USAGE[variant]}</Code>
      </section>

      <section aria-labelledby="bound" className="space-y-3">
        <h2 id="bound" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Bound to a form</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Tabs value={form} onValueChange={(v) => setForm(v as typeof form)}>
            <TabsList aria-label="Form">{DEMO_FORMS.map((f) => <TabsTrigger key={f} value={f}>{f}</TabsTrigger>)}</TabsList>
          </Tabs>
          <Tabs value={renderer} onValueChange={(v) => setRenderer(v as StepRenderer)}>
            <TabsList aria-label="Renderer">
              <TabsTrigger value="tanstack">TanStack Form</TabsTrigger>
              <TabsTrigger value="rjsf">RJSF</TabsTrigger>
              <TabsTrigger value="jsonforms">JSON Forms</TabsTrigger>
            </TabsList>
          </Tabs>
          <Tabs value={variant} onValueChange={(v) => void navigate({ to: "/stepper/$variant", params: { variant: String(v) } })}>
            <TabsList aria-label="Layout"><TabsTrigger value="side">Side bar</TabsTrigger><TabsTrigger value="top">Top bar</TabsTrigger></TabsList>
          </Tabs>
          {variant === "side" && (
            <label className="flex items-center gap-2 text-sm"><Switch checked={reorder} onCheckedChange={setReorder} aria-label="Reorder steps" />Reorder steps</label>
          )}
          <Button variant="ghost" size="sm" onClick={() => { try { localStorage.removeItem(storeKey(form)) } catch { /* ignore */ } if (spec) setSteps(defaultSteps(form, spec)) }}>Reset order</Button>
        </div>
        {error && <p role="alert" className="text-destructive-ink">Could not load ({error}). Is the backend running?</p>}
        {!spec && !error && <p className="text-muted-foreground">Loading…</p>}
        {spec && (
          <StepForm
            key={`${form}/${variant}`} spec={spec} form={form} client="sandbox" steps={valid} variant={variant} renderer={renderer}
            value={value} onChange={setValue} onSubmit={setSubmitted} onReorder={reorderSteps} reorderable={variant === "top" ? true : reorder}
          />
        )}
        {submitted && <Code label="Submitted value">{JSON.stringify(submitted, null, 1)}</Code>}
      </section>
    </div>
  )
}
