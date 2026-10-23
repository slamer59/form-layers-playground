import { Link, useParams } from "@tanstack/react-router"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { LayoutEditor } from "@/editor/LayoutEditor"
import { cleanLayout, fitSpans, layoutFromUischema, type LayoutRow } from "@/editor/layout"
import { FieldInspectorPanel, type Dependency } from "@/editor/FieldInspectorPanel"
import { type FieldOverlay, type JsonProp } from "@/editor/overlay"
import {
  getCodeSchema, getOverlay, getSpec, saveOverlay, validate,
  type FormError, type FormOverlay, type JsonSchemaObject, type Spec,
} from "@/lib/api"
import { JsonFormsRenderer } from "@/renderers/jsonforms"
import { RjsfRenderer } from "@/renderers/rjsf"
import { TanstackFormRenderer } from "@/renderers/tanstack"

type Renderer = "tanstack" | "rjsf" | "jsonforms"
type Values = Record<string, unknown>

const isSingleEq = (r: NonNullable<FormOverlay["rules"]>[number]) => r.when.length === 1 && r.when[0].op === "eq"

export function FormPage() {
  const { form, client } = useParams({ strict: false }) as { form: string; client: string }
  const [renderer, setRenderer] = useState<Renderer>("tanstack")
  const [spec, setSpec] = useState<Spec | null>(null)
  const [code, setCode] = useState<JsonSchemaObject | null>(null)
  const [overlay, setOverlay] = useState<FormOverlay>({})
  const [value, setValue] = useState<Values>({})
  const [errors, setErrors] = useState<FormError[]>([])
  const [saveError, setSaveError] = useState<string[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [edit, setEdit] = useState(false)
  const [sel, setSel] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      const [s, o, c] = await Promise.all([getSpec(form, client), getOverlay(client, form), getCodeSchema(form)])
      setSpec(s); setOverlay(o); setCode(c); setLoadError(null)
    } catch (e) { setLoadError((e as Error).message) }
  }, [form, client])
  useEffect(() => { setSpec(null); setValue({}); setErrors([]); setSel(null); void reload() }, [reload])

  const persist = async (next: FormOverlay) => {
    try { await saveOverlay(client, form, next); setSaveError([]); await reload() }
    catch (e) { const b = (e as { body?: { detail?: string[] } }).body; setSaveError(b?.detail ?? [(e as Error).message]) }
  }
  // Optimistic layout: shown immediately, dropped on success (reload brings the saved one) or on refusal (rollback).
  const [pendingRows, setPendingRows] = useState<LayoutRow[] | null>(null)
  const relayout = async (rows: LayoutRow[]) => {
    setPendingRows(rows)
    try { await saveOverlay(client, form, { ...overlay, layout: rows, fields: fitSpans(rows, overlay.fields) }); setSaveError([]); await reload() }
    catch (e) { const b = (e as { body?: { detail?: string[] } }).body; setSaveError(b?.detail ?? [(e as Error).message]) }
    finally { setPendingRows(null) }
  }
  const setSpan = (key: string, span: number) => {
    const { span: _old, ...rest } = overlay.fields?.[key] ?? {}
    const fields = { ...(overlay.fields ?? {}) }
    const next: FieldOverlay = span > 1 ? { ...rest, span } : rest
    if (Object.keys(next).length) fields[key] = next; else delete fields[key]
    void persist({ ...overlay, fields })
  }
  // The inspector is non-modal and closes on outside presses; presses inside the layout editor (drag, width, rows) must keep it open.
  const pressInEditor = useRef(false)
  const markPress = () => { pressInEditor.current = true; setTimeout(() => { pressInEditor.current = false }, 0) }
  const fieldOverlay = (sel && overlay.fields?.[sel]) || {}
  const setField = (key: string, next: FieldOverlay) => {
    const fields = { ...(overlay.fields ?? {}) }
    if (Object.keys(next).length) fields[key] = next; else delete fields[key]
    void persist({ ...overlay, fields })
  }
  const dependency: Dependency | null = useMemo(() => {
    const r = sel ? overlay.rules?.find((x) => x.show.includes(sel) && isSingleEq(x)) : undefined
    return r ? { when: r.when[0].field, eq: Boolean(r.when[0].value), require: r.require.includes(sel!) } : null
  }, [overlay, sel])
  const setDependency = (next: Dependency | null) => {
    if (!sel) return
    const rules = (overlay.rules ?? []).filter((x) => !(x.show.includes(sel) && isSingleEq(x)))
    if (next) rules.push({ when: [{ field: next.when, op: "eq", value: next.eq }], show: [sel], require: next.require ? [sel] : [] })
    void persist({ ...overlay, rules })
  }

  if (loadError) return <p role="alert" className="p-6 text-destructive">Could not load {form}/{client}: {loadError}</p>
  if (!spec || !code) return <p className="p-6 text-muted-foreground">Loading…</p>

  const props = spec.schema.properties
  const controllers = Object.entries(props).filter(([k, p]) => p.type === "boolean" && k !== sel).map(([key, p]) => ({ key, label: p.title ?? key }))
  const codeRequired = (key: string) => (code.required ?? []).includes(key)
  const common = { schema: spec.schema, uischema: spec.uischema, value, onChange: setValue, errors }
  const run = async () => setErrors((await validate(form, client, value)).errors)

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 p-6">
      <nav className="flex items-center gap-2 text-sm text-muted-foreground">
        <Link to="/" className="hover:underline">Forms</Link><span>/</span>
        <span className="font-mono text-foreground">{form}</span><span>/</span><span className="font-mono text-foreground">{client}</span>
        <span className="ml-auto font-mono">overlay v{spec.version}</span>
      </nav>

      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={renderer} onValueChange={(v) => setRenderer(v as Renderer)}>
          <TabsList>
            <TabsTrigger value="tanstack">TanStack Form</TabsTrigger>
            <TabsTrigger value="rjsf">RJSF</TabsTrigger>
            <TabsTrigger value="jsonforms">JSON Forms</TabsTrigger>
          </TabsList>
        </Tabs>
        <Button variant={edit ? "default" : "outline"} onClick={() => { setEdit(!edit); setSel(null) }} aria-pressed={edit}>Edit mode</Button>
        <Button variant="outline" onClick={run}>Validate on server</Button>
      </div>

      {edit && (
        <div className="space-y-2 rounded-lg border border-dashed p-3" onPointerDownCapture={markPress}>
          <p className="text-sm text-muted-foreground">Select a field to edit how <b>{client}</b> sees it. Drag fields between cells and rows to change the layout.</p>
          <LayoutEditor
            rows={pendingRows ?? cleanLayout(overlay.layout ?? layoutFromUischema(spec.uischema), Object.keys(props))}
            fields={overlay.fields} rules={overlay.rules} required={spec.schema.required}
            selected={sel} onSelect={setSel} onChange={(r) => void relayout(r)} onSpan={setSpan}
          />
          {saveError.length > 0 && <p role="alert" className="text-sm text-destructive">Server refused: {saveError.join("; ")}</p>}
        </div>
      )}

      <div className="rounded-lg border bg-card p-4">
        {renderer === "tanstack" && <TanstackFormRenderer {...common} />}
        {renderer === "rjsf" && <RjsfRenderer {...common} rjsf={spec.rjsf} />}
        {renderer === "jsonforms" && <JsonFormsRenderer {...common} />}
      </div>

      <details className="rounded-lg border p-3 text-sm">
        <summary className="cursor-pointer">Resolved spec and current value</summary>
        <pre className="mt-2 max-h-72 overflow-auto font-mono text-xs">{JSON.stringify({ value, uischema: spec.uischema, overlay }, null, 2)}</pre>
      </details>

      {sel && code.properties[sel] && (
        <FieldInspectorPanel
          key={`${client}/${form}/${sel}`}
          open onOpenChange={(o) => !o && !pressInEditor.current && setSel(null)}
          fieldKey={sel} prop={code.properties[sel] as unknown as JsonProp} requiredInCode={codeRequired(sel)}
          overlay={fieldOverlay} layerName={client}
          onChange={(next) => setField(sel, next)} onReset={() => { setField(sel, {}); setDependency(null) }}
          controllers={controllers} dependency={dependency} onDependencyChange={setDependency}
        />
      )}
    </div>
  )
}
