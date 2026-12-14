import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { FieldCapability } from "@/lib/api"
import {
  allowedWidgets,
  checkFieldOverlay,
  defaultWidget,
  withProp,
  type FieldOverlay,
} from "./overlay"

const sortKeys = (o: unknown): unknown =>
  Array.isArray(o) ? o.map(sortKeys)
  : o && typeof o === "object" ? Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, sortKeys(v)]))
  : o

export type Dependency = { when: string; eq: boolean; require: boolean }

export type InspectorBodyProps = {
  fieldKey: string
  /** The field's entry from GET /api/forms/{form}/fields: widgets, limits, choices and status. */
  entry: FieldCapability
  /** The overlay of the layer being edited (what gets saved), not the merged result. */
  overlay: FieldOverlay
  layerName: string
  onChange: (next: FieldOverlay) => void
  onReset: () => void
  /** Boolean fields this field may depend on. Omit to hide the dependency section. */
  className?: string
  controllers?: { key: string; label: string }[]
  dependency?: Dependency | null
  onDependencyChange?: (next: Dependency | null) => void
}

/** The inspector form, with no container: docked in a DockPanel tab, or wrapped by FieldInspectorPanel's Sheet. */
export function InspectorBody({
  fieldKey, entry, overlay, layerName, onChange, onReset,
  controllers, dependency, onDependencyChange, className,
}: InspectorBodyProps) {
  const [errors, setErrors] = useState<string[]>([])
  const kind = entry.kind ?? entry.type
  const numeric = ["integer", "number", "int", "float"].includes(kind)
  const choicesAll = (entry.choices as string[] | null | undefined) ?? undefined
  const shownChoices = (overlay.choices as string[] | undefined) ?? choicesAll ?? []
  const widgetOptions = allowedWidgets(entry)
  const defaultW = defaultWidget(entry)
  const fallbackW = defaultW || widgetOptions[0] || ""
  const shownWidget = overlay.widget && widgetOptions.includes(overlay.widget) ? overlay.widget : fallbackW

  // Every edit goes through the guard; a rejected edit is explained and never saved.
  const apply = (next: FieldOverlay) => {
    const problems = checkFieldOverlay(entry, next)
    setErrors(problems)
    // A blur with an unchanged value must not save (a PUT bumps the overlay version).
    if (!problems.length && JSON.stringify(sortKeys(next)) !== JSON.stringify(sortKeys(overlay))) onChange(next)
  }
  const num = (v: string) => (v === "" ? undefined : Number(v))

  return (
    <FieldGroup className={className}>
      {errors.length > 0 && (
        <div role="alert" className="rounded-md bg-destructive/10 p-2 text-sm text-destructive-ink">
          <b className="block">Not saved. The code does not allow this:</b>
          {errors.map((e) => <div key={e}>{e}</div>)}
        </div>
      )}

      {entry.status === "limited" && (
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <Badge variant="outline" className="shrink-0">limited</Badge>
          <span>{entry.note || "Only the overlay properties listed by the catalogue apply."}</span>
        </p>
      )}

      <Field>
        <FieldLabel htmlFor="ov-label">Label</FieldLabel>
        <Input id="ov-label" defaultValue={overlay.label ?? ""} placeholder={entry.title ?? fieldKey}
          onBlur={(e) => apply(withProp(overlay, "label", e.target.value.trim()))} />
      </Field>

      <Field>
        <FieldLabel htmlFor="ov-help">Help text</FieldLabel>
        <Input id="ov-help" defaultValue={overlay.help ?? ""} placeholder="Shown under the field"
          onBlur={(e) => apply(withProp(overlay, "help", e.target.value.trim()))} />
      </Field>

      {entry.overlay.includes("placeholder") && (
        <Field>
          <FieldLabel htmlFor="ov-ph">Placeholder</FieldLabel>
          <Input id="ov-ph" defaultValue={overlay.placeholder ?? ""}
            onBlur={(e) => apply(withProp(overlay, "placeholder", e.target.value.trim()))} />
        </Field>
      )}

      {widgetOptions.length > 0 ? (
        <Field>
          <FieldLabel>Shown as</FieldLabel>
          <Select value={shownWidget}
            onValueChange={(w) => apply(withProp(overlay, "widget", w === fallbackW ? undefined : (w as string)))}>
            <SelectTrigger className="w-full" aria-label="Shown as"><SelectValue /></SelectTrigger>
            <SelectContent>
              {widgetOptions.map((w) => (
                <SelectItem key={w} value={w}>{w}{w === defaultW ? " (default)" : ""}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>Widgets that can show {kind}: {widgetOptions.length}.</FieldDescription>
        </Field>
      ) : (
        <p className="text-xs text-muted-foreground">No widget choice for {kind} fields; the catalogue marks it {entry.status}.</p>
      )}

      {numeric && (
        <div className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel htmlFor="ov-min">Minimum</FieldLabel>
            <Input id="ov-min" type="number" defaultValue={overlay.min ?? ""} placeholder={String(entry.limits.minimum ?? "")}
              onBlur={(e) => apply(withProp(overlay, "min", num(e.target.value)))} />
            {entry.limits.minimum != null && <FieldDescription>code: {entry.limits.minimum}</FieldDescription>}
          </Field>
          <Field>
            <FieldLabel htmlFor="ov-max">Maximum</FieldLabel>
            <Input id="ov-max" type="number" defaultValue={overlay.max ?? ""} placeholder={String(entry.limits.maximum ?? "")}
              onBlur={(e) => apply(withProp(overlay, "max", num(e.target.value)))} />
            {entry.limits.maximum != null && <FieldDescription>code: {entry.limits.maximum}</FieldDescription>}
          </Field>
        </div>
      )}

      {choicesAll && (
        <Field>
          <FieldLabel>Choices offered</FieldLabel>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {choicesAll.map((c) => (
              <label key={c} className="flex items-center gap-2 text-sm">
                <Checkbox checked={shownChoices.includes(c)} aria-label={c}
                  onCheckedChange={(on) => {
                    const next = on ? choicesAll.filter((x) => x === c || shownChoices.includes(x)) : shownChoices.filter((x) => x !== c)
                    apply(withProp(overlay, "choices", next.length === choicesAll.length ? undefined : next))
                  }} />
                {c}
              </label>
            ))}
          </div>
          <FieldDescription>Only a subset of the {choicesAll.length} the code defines.</FieldDescription>
        </Field>
      )}

      <Field orientation="horizontal">
        <Checkbox id="ov-required" checked={entry.required || !!overlay.required} disabled={entry.required}
          onCheckedChange={(on) => apply(withProp(overlay, "required", on ? true : undefined))} />
        <FieldLabel htmlFor="ov-required">Required</FieldLabel>
        {entry.required && <Badge variant="secondary">required in code</Badge>}
      </Field>

      <Field orientation="horizontal">
        <Checkbox id="ov-hidden" checked={!!overlay.hidden}
          onCheckedChange={(on) => apply(withProp(overlay, "hidden", on ? true : undefined))} />
        <FieldLabel htmlFor="ov-hidden">Hidden</FieldLabel>
      </Field>

      {controllers && onDependencyChange && (
        <Field>
          <FieldLabel>Depends on another field</FieldLabel>
          <Select value={dependency?.when ?? "__always"} items={[{ value: "__always", label: "Always shown" }, ...(controllers ?? []).map((c) => ({ value: c.key, label: `Only when "${c.label}" is…` }))]}
            onValueChange={(v) => onDependencyChange(v === "__always" ? null : { when: v as string, eq: dependency?.eq ?? true, require: dependency?.require ?? false })}>
            <SelectTrigger className="w-full" aria-label="Depends on"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__always">Always shown</SelectItem>
              {controllers.map((c) => <SelectItem key={c.key} value={c.key}>Only when "{c.label}" is…</SelectItem>)}
            </SelectContent>
          </Select>
          {dependency && (
            <div className="flex flex-col gap-2">
              <Select value={String(dependency.eq)} items={[{ value: "true", label: "ticked" }, { value: "false", label: "not ticked" }]} onValueChange={(v) => onDependencyChange({ ...dependency, eq: v === "true" })}>
                <SelectTrigger className="w-full" aria-label="Condition value"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">ticked</SelectItem>
                  <SelectItem value="false">not ticked</SelectItem>
                </SelectContent>
              </Select>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={dependency.require} onCheckedChange={(on) => onDependencyChange({ ...dependency, require: !!on })} />
                Required when shown
              </label>
            </div>
          )}
        </Field>
      )}

      <Button variant="outline" onClick={() => { setErrors([]); onReset() }}
        disabled={Object.keys(overlay).length === 0 && !dependency}>
        Reset this field in {layerName}
      </Button>
    </FieldGroup>
  )
}

