// A multi-step form: the Stepper bar + ONLY the current step's fields (through the chosen renderer),
// Back / Next / Submit, a progress line, per-step server validation, focus on the step heading.
// The full value is kept (SHOW rules may depend on a field of another step); only the display is a subset.
import { useEffect, useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { StepperContent } from "@/components/ui/stepper"
import { validate as serverValidate, type FormError, type Spec } from "@/lib/api"
import { pickFields } from "@/lib/pickField"
import { JsonFormsRenderer } from "@/renderers/jsonforms"
import { RjsfRenderer } from "@/renderers/rjsf"
import { TanstackFormRenderer } from "@/renderers/tanstack"
import { StepperBar } from "./Stepper"
import { deriveStatuses, filterErrors, neighbourId, type Step } from "./steps"

type Values = Record<string, unknown>
export type StepRenderer = "tanstack" | "rjsf" | "jsonforms"

export type StepFormProps = {
  spec: Spec
  /** Form and client the server validates against. */
  form: string
  client: string
  steps: Step[]
  variant?: "side" | "top"
  renderer?: StepRenderer
  value: Values
  onChange: (value: Values) => void
  /** Extra (external) errors, e.g. from a submit; merged with the ones found by Next. */
  errors?: FormError[]
  onSubmit?: (value: Values) => void
  /** Reorder: called with the new step order. Default on for the top bar, set `reorderable` for the side one. */
  onReorder?: (steps: Step[]) => void
  reorderable?: boolean
  /** Replace the server call (tests). */
  validate?: (form: string, client: string, values: unknown) => Promise<{ errors: FormError[] }>
}

export function StepForm({ spec, form, client, steps, variant = "side", renderer = "tanstack", value, onChange, errors = [], onSubmit, onReorder, reorderable, validate = serverValidate }: StepFormProps) {
  const [activeId, setActiveId] = useState(steps[0]?.id ?? "")
  const [passed, setPassed] = useState<string[]>([])
  const [found, setFound] = useState<FormError[]>([])
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const moved = useRef(false)

  const current = steps.find((s) => s.id === activeId) ?? steps[0]
  const index = steps.findIndex((s) => s.id === current?.id)
  const all = useMemo(() => [...found, ...errors], [found, errors])
  const statuses = useMemo(() => deriveStatuses(steps, { activeId: current?.id ?? "", visited: passed, errors: all }), [steps, current?.id, passed, all])
  const shown = useMemo(() => pickFields(spec, current?.fields ?? []), [spec, current?.fields])
  const next = current ? neighbourId(steps, current.id, 1) : null
  const prev = current ? neighbourId(steps, current.id, -1) : null

  // focus moves to the step heading when the step changes (not on first render)
  useEffect(() => { if (moved.current) heading.current?.focus(); moved.current = true }, [current?.id])
  if (!current) return null

  const go = (id: string) => { setFailure(null); setActiveId(id) }
  const check = async (fields: string[]) => {
    setBusy(true); setFailure(null)
    try { return filterErrors((await validate(form, client, value)).errors, fields) }
    catch (e) { setFailure(`Could not validate: ${(e as Error).message}`); return null }
    finally { setBusy(false) }
  }
  const settle = (fields: string[], errs: FormError[]) => setFound((f) => [...f.filter((e) => !fields.includes(String(e.path[0]))), ...errs])
  const onNext = async () => {
    const errs = await check(current.fields)
    if (!errs) return
    settle(current.fields, errs)
    if (errs.length) return
    setPassed((p) => (p.includes(current.id) ? p : [...p, current.id]))
    if (next) go(next)
  }
  const onFinish = async () => {
    setBusy(true); setFailure(null)
    let errs: FormError[]
    try { errs = (await validate(form, client, value)).errors.filter((e) => e.path.length > 0) } catch (e) { setFailure(`Could not validate: ${(e as Error).message}`); setBusy(false); return }
    setBusy(false)
    setFound(errs)
    const bad = steps.find((s) => filterErrors(errs, s.fields).length)
    if (bad) return go(bad.id)
    setPassed(steps.map((s) => s.id))
    onSubmit?.(value)
  }
  // Only this step's keys come from the renderer; everything else of the value stays as it was.
  const change = (v: Values) => {
    const rest = Object.fromEntries(Object.entries(value).filter(([k]) => !current.fields.includes(k)))
    onChange({ ...rest, ...Object.fromEntries(Object.entries(v).filter(([k]) => current.fields.includes(k))) })
  }
  const stepErrors = filterErrors(all, current.fields)
  const common = { schema: shown.schema, uischema: shown.uischema, value, onChange: change, errors: stepErrors }
  const errorSteps = steps.filter((s) => statuses[s.id] === "error")

  return (
    <StepperBar
      variant={variant} steps={steps} activeId={current.id} onActiveChange={go} statuses={statuses}
      onReorder={onReorder} reorderable={reorderable}
    >
      <StepperContent value={current.id} data-testid="step-panel" className="space-y-4">
        <div>
          <p className="text-sm text-muted-foreground" data-testid="step-progress">Step {index + 1} of {steps.length}</p>
          <div aria-hidden className="mt-1 h-1 w-full rounded-full bg-muted"><div className="h-full rounded-full bg-primary motion-safe:transition-all" style={{ width: `${((index + 1) / steps.length) * 100}%` }} /></div>
          <h2 ref={heading} tabIndex={-1} className="mt-3 text-lg font-medium tracking-tight outline-none focus-visible:underline">{current.title}</h2>
          {current.description && <p className="text-sm text-muted-foreground">{current.description}</p>}
        </div>
        {errorSteps.length > 0 && stepErrors.length === 0 && (
          <p role="alert" className="text-sm text-destructive-ink">Fix the steps with errors: {errorSteps.map((s) => s.title).join(", ")}.</p>
        )}
        <div className="rounded-lg border bg-card p-4">
          {current.fields.length === 0 && <p className="text-sm text-muted-foreground">Nothing to fill in on this step.</p>}
          {current.fields.length > 0 && (
            <div key={`${renderer}/${current.id}`}>
              {renderer === "tanstack" && <TanstackFormRenderer {...common} />}
              {renderer === "rjsf" && <RjsfRenderer {...common} rjsf={shown.rjsf} />}
              {renderer === "jsonforms" && <JsonFormsRenderer {...common} />}
            </div>
          )}
        </div>
        {failure && <p role="alert" className="text-sm text-destructive-ink">{failure}</p>}
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" disabled={!prev || busy} onClick={() => prev && go(prev)}>Back</Button>
          {next
            ? <Button type="button" disabled={busy} onClick={() => void onNext()}>Next</Button>
            : <Button type="button" disabled={busy} onClick={() => void onFinish()}>Submit</Button>}
        </div>
      </StepperContent>
    </StepperBar>
  )
}
