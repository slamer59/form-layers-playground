// One place that shows a form AND lets you edit it: spec/overlay loading, the three renderers, Edit mode
// (2D layout editor + Edit pills on every rendered field), and the docked right column with
// Inspector | Overlay | Value | UI schema | JSON Schema. Used by /f/$form/$client and the show-case pages.
import { useCallback, useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"
import { useDetailsPanel } from "@/layout/details-panel"
import { CodeBlock, DockPanel } from "@/layout/DockPanel"
import {
  getCodeSchema, getOverlay, getSpec, saveOverlay, validate,
  type FormError, type FormOverlay, type JsonSchemaObject, type Spec,
} from "@/lib/api"
import { JsonFormsRenderer } from "@/renderers/jsonforms"
import { RjsfRenderer } from "@/renderers/rjsf"
import { TanstackFormRenderer } from "@/renderers/tanstack"
import { catalogueFields, controllersFor, findCatalogueField } from "./catalogue"
import { EditableForm, type FieldTags } from "./EditableForm"
import { FieldList } from "./FieldList"
import { InspectorBody, type Dependency } from "./InspectorBody"
import { canonicalLayout, cleanLayout, defaultLayout, fitSpans, splitOverflow, type LayoutRow } from "./layout"
import { type FieldOverlay } from "./overlay"
import { overlayToYaml } from "./overlayYaml"
import { TypesTable } from "./TypesTable"
import { useCatalogue } from "./useCatalogue"

export type Renderer = "tanstack" | "rjsf" | "jsonforms"
type Values = Record<string, unknown>
const isSingleEq = (r: NonNullable<FormOverlay["rules"]>[number]) => r.when.length === 1 && r.when[0].op === "eq"
const refusal = (e: unknown) => (e as { body?: { detail?: string[] } }).body?.detail ?? [(e as Error).message]

export type FormWorkbenchProps = {
  form: string
  client: string
  /** Initial renderer (default tanstack). */
  renderer?: Renderer
  /** Hide the renderer switcher and always use `renderer`. */
  lockRenderer?: boolean
  /** Show a "Reset to defaults" button that saves an empty overlay. */
  resettable?: boolean
  title?: string
  subtitle?: string
}

export function FormWorkbench({ form, client, renderer: initial = "tanstack", lockRenderer, resettable, title, subtitle }: FormWorkbenchProps) {
  const { open: detailsOpen } = useDetailsPanel()
  const [picked, setRenderer] = useState<Renderer>(initial)
  const renderer = lockRenderer ? initial : picked
  const [spec, setSpec] = useState<Spec | null>(null)
  const [code, setCode] = useState<JsonSchemaObject | null>(null)
  const [overlay, setOverlay] = useState<FormOverlay>({})
  const [value, setValue] = useState<Values>({})
  const [epoch, setEpoch] = useState(0)
  const [errors, setErrors] = useState<FormError[]>([])
  const [saveError, setSaveError] = useState<string[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [edit, setEdit] = useState(false)
  // Edit mode renders overlay-hidden fields too, so their boxes/pills/drags exist on the form.
  const [editSpec, setEditSpec] = useState<Spec | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  // Optimistic layout: shown immediately, dropped on success (reload brings the saved one) or on refusal.
  const [pendingRows, setPendingRows] = useState<LayoutRow[] | null>(null)
  const [tab, setTab] = useState("overlay")
  const catalogue = useCatalogue(form)
  const catalogueItems = useMemo(() => catalogueFields(catalogue.fields), [catalogue.fields])
  const select = useCallback((k: string | null) => { setSel(k); if (k) setTab("inspector") }, [])

  const reload = useCallback(async () => {
    try {
      const [s, o, c] = await Promise.all([getSpec(form, client), getOverlay(client, form), getCodeSchema(form)])
      setSpec(s); setOverlay(o); setCode(c); setLoadError(null)
    } catch (e) { setLoadError((e as Error).message) }
  }, [form, client])
  useEffect(() => {
    setSpec(null); setValue({}); setErrors([]); setSel(null); setPendingRows(null); void reload()
  }, [reload])
  useEffect(() => {
    if (!edit) { setEditSpec(null); return }
    let live = true
    getSpec(form, client, true)
      .then((s) => { if (live) setEditSpec(s) })
      .catch((e) => { if (live) setLoadError((e as Error).message) })
    return () => { live = false }
    // `overlay` changes after a save: the edit spec must re-apply the new nested layout.
  }, [edit, form, client, overlay])

  const persist = async (next: FormOverlay) => {
    try { await saveOverlay(client, form, next); setSaveError([]); await reload() }
    catch (e) { setSaveError(refusal(e)) }
  }
  /** Save rows and show them until the reload lands; on refusal the pending rows are dropped. */
  const relayout = async (rows: LayoutRow[]) => {
    // canonical order groups each scope under its parent control; a row never keeps a second line
    const ordered = canonicalLayout(rows, sections)
    const fitted = fitSpans(ordered, overlay.fields)
    const span = (k: string) => fitted[k]?.span
    const split = splitOverflow(ordered, span)
    setPendingRows(split)
    try { await saveOverlay(client, form, { ...overlay, layout: split, fields: fitSpans(split, fitted) }); setSaveError([]); await reload() }
    catch (e) { setSaveError(refusal(e)) }
    finally { setPendingRows(null) }
  }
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

  // Required badges: the schema's top-level keys plus every nested key the catalogue marks required.
  const requiredKeys = useMemo(() => {
    const out = [...(spec?.schema.required ?? [])]
    for (const item of catalogueItems) if (item.entry.required && !out.includes(item.key)) out.push(item.key)
    return out
  }, [catalogueItems, spec])
  const tags = useMemo(() => {
    const t: Record<string, FieldTags> = {}
    for (const [k, o] of Object.entries(overlay.fields ?? {})) if (o.hidden) t[k] = { hidden: true }
    for (const r of overlay.rules ?? []) {
      if (!isSingleEq(r)) continue
      for (const k of r.show) t[k] = { ...t[k], dependsOn: `only if ${r.when[0].field} = ${String(r.when[0].value)}${r.require.includes(k) ? ", required" : ""}` }
    }
    for (const k of requiredKeys) t[k] = { ...t[k], required: true }
    return t
  }, [overlay, requiredKeys])

  // Direct children of every nested parent offered by the catalogue (union branches deduplicated).
  const nestedChildren = useMemo(() => {
    const out: Record<string, string[]> = {}
    const seen = new Map<string, Set<string>>()
    for (const item of catalogueItems) {
      const parent = item.entry.parent
      if (!parent || !item.key.startsWith(`${parent}.`)) continue
      const leaf = item.key.slice(parent.length + 1)
      const known = seen.get(parent) ?? new Set<string>()
      if (known.has(leaf)) continue
      known.add(leaf)
      seen.set(parent, known)
      ;(out[parent] ??= []).push(leaf)
    }
    return out
  }, [catalogueItems])
  const sections = useMemo(() => Object.fromEntries(Object.keys(nestedChildren).map((parent) => {
    const item = catalogueItems.find((i) => i.key === parent)
    return [parent, { label: item?.title ?? parent }]
  })), [catalogueItems, nestedChildren])
  const initialRows = useMemo(() => {
    if (!spec) return []
    const keys = [
      ...Object.keys(spec.schema.properties ?? {}),
      ...Object.entries(nestedChildren).flatMap(([parent, leaves]) => leaves.map((leaf) => `${parent}.${leaf}`)),
    ]
    // a saved layout is authoritative; without one, rows include the nested branches' rows
    const rows = overlay.layout ? cleanLayout(overlay.layout, keys) : defaultLayout(spec.schema, spec.uischema, nestedChildren)
    return splitOverflow(canonicalLayout(rows, sections), (k) => overlay.fields?.[k]?.span)
  }, [nestedChildren, overlay, sections, spec])
  const shownRows = pendingRows ?? initialRows

  if (loadError) return <p role="alert" className="p-6 text-destructive">Could not load {form}/{client}: {loadError}</p>
  if (catalogue.error) return <p role="alert" className="p-6 text-destructive">Could not load the type catalogue for {form}: {catalogue.error}</p>
  if (!spec || !code || catalogue.loading) return <p className="p-6 text-muted-foreground">Loading…</p>

  const selectedField = sel ? findCatalogueField(catalogueItems, sel) : undefined
  const controllers = selectedField
    ? controllersFor(catalogueItems, selectedField).map((c) => ({
        key: c.key,
        label: `${c.title}${c.branches.length ? ` (${c.branches.join(" · ")})` : ""}`,
      }))
    : []
  const shown = editSpec ?? spec
  const common = { schema: shown.schema, uischema: shown.uischema, value, onChange: setValue, errors }
  // With hidden fields rendered, the strip would duplicate them.
  const hiddenFields = editSpec ? [] : Object.entries(overlay.fields ?? {}).filter(([k, o]) => o.hidden && code.properties[k])
    .map(([key]) => ({ key, label: (code.properties[key].title as string | undefined) ?? key }))
  const run = async () => setErrors((await validate(form, client, value)).errors)
  const reset = async () => { setValue({}); setErrors([]); setEpoch((n) => n + 1); setSel(null); await persist({}) }

  const inspector = (
    <div className="space-y-3">
      <FieldList items={catalogueItems} selected={sel} onSelect={(key) => select(key)} />
      {selectedField ? (
        <div className="space-y-3">
          <div>
            <p className="font-mono text-sm font-medium">{selectedField.key}</p>
            <p className="text-xs text-muted-foreground">
              {selectedField.entry.title ?? selectedField.key}
              {selectedField.branches.length > 0 && ` · ${selectedField.branches.join(" · ")}`}
              {" · "}editing layer <b>{client}</b>
            </p>
          </div>
          <InspectorBody
            key={`${client}/${form}/${selectedField.key}`}
            fieldKey={selectedField.key} entry={selectedField.entry}
            overlay={(overlay.fields?.[selectedField.key]) || {}} layerName={client}
            onChange={(next) => setField(selectedField.key, next)} onReset={() => { setField(selectedField.key, {}); setDependency(null) }}
            controllers={controllers} dependency={dependency} onDependencyChange={setDependency}
          />
        </div>
      ) : <p className="text-sm text-muted-foreground">Select a field in the list, in the form (click it, or its Edit pill). Esc deselects.</p>}
    </div>
  )

  const tabs = [
    ...(edit ? [{ id: "inspector", label: "Inspector", content: inspector }] : []),
    { id: "overlay", label: "Overlay", content: <CodeBlock label={`Saved overlay for ${client}`}>{overlayToYaml(overlay as Record<string, unknown>)}</CodeBlock> },
    { id: "value", label: "Value", content: <CodeBlock label="Current value">{JSON.stringify(value, null, 2)}</CodeBlock> },
    { id: "uischema", label: "UI schema", content: <CodeBlock label="UI schema">{JSON.stringify(spec.uischema, null, 2)}</CodeBlock> },
    { id: "schema", label: "JSON Schema", content: <CodeBlock label="JSON Schema">{JSON.stringify(spec.schema, null, 2)}</CodeBlock> },
    { id: "types", label: "Types", content: <TypesTable types={catalogue.types} /> },
  ]
  const activeTab = tabs.some((t) => t.id === tab) ? tab : "overlay"

  return (
    <div className={cn("flex w-full flex-col lg:flex-row", detailsOpen && "lg:pr-[24rem]")} data-testid="form-workbench">
      <section className="mx-auto min-w-0 w-full max-w-4xl flex-1 space-y-4 p-6">
        {(title || subtitle) && (
          <header>
            {title && <h1 className="text-xl font-semibold tracking-tight">{title}</h1>}
            {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          </header>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {!lockRenderer && (
            <Tabs value={renderer} onValueChange={(v) => setRenderer(v as Renderer)}>
              <TabsList>
                <TabsTrigger value="tanstack">TanStack Form</TabsTrigger>
                <TabsTrigger value="rjsf">RJSF</TabsTrigger>
                <TabsTrigger value="jsonforms">JSON Forms</TabsTrigger>
              </TabsList>
            </Tabs>
          )}
          <Button variant={edit ? "default" : "outline"} onClick={() => { setEdit(!edit); setSel(null) }} aria-pressed={edit}>Edit mode</Button>
          <Button variant="outline" onClick={run}>Validate on server</Button>
          {resettable && <Button variant="outline" onClick={() => void reset()}>Reset to defaults</Button>}
          <span className="ml-auto font-mono text-sm text-muted-foreground">{client} · overlay v{spec.version}</span>
        </div>

        {edit && (
          <p className="text-sm text-muted-foreground">
            Click a field (or its Edit pill) to edit how <b>{client}</b> sees it. Fields and rows are dragged
            directly on the form: grab a field's grip (or the box) to move it, and use the row toolbar to change
            columns, order or add rows. Every variant of a union is shown together; the badge on a field lists
            the variants (countries) it belongs to.
          </p>
        )}
        {saveError.length > 0 && <p role="alert" className="text-sm text-destructive">Server refused: {saveError.join("; ")}</p>}

        <div className="rounded-lg border bg-card p-4" onClick={(e) => { if (edit && e.target === e.currentTarget) setSel(null) }}>
          <EditableForm
            schema={shown.schema} uischema={shown.uischema} enabled={edit} selected={sel} onSelect={select}
            tags={tags} hiddenFields={hiddenFields}
            rows={shownRows} sections={sections} onLayoutChange={(r) => void relayout(r)}
          >
            <div key={epoch}>
              {renderer === "tanstack" && <TanstackFormRenderer {...common} />}
              {renderer === "rjsf" && <RjsfRenderer {...common} rjsf={shown.rjsf} />}
              {renderer === "jsonforms" && <JsonFormsRenderer {...common} />}
            </div>
          </EditableForm>
        </div>
      </section>
      <div className="min-w-0">
        <DockPanel tabs={tabs} value={activeTab} onValueChange={setTab} />
      </div>
    </div>
  )
}
