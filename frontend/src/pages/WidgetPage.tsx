import { useParams } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { getSpec, type Spec } from "@/lib/api"
import { pickField } from "@/lib/pickField"
import { WIDGET_ITEMS, docUrl } from "@/lib/widgets"
import { JsonFormsRenderer } from "@/renderers/jsonforms"
import { RjsfRenderer } from "@/renderers/rjsf"
import { TanstackFormRenderer } from "@/renderers/tanstack"

type Values = Record<string, unknown>

export function WidgetPage() {
  const { widget } = useParams({ strict: false }) as { widget: string }
  const item = WIDGET_ITEMS.find((w) => w.slug === widget)
  const [spec, setSpec] = useState<Spec | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [values, setValues] = useState<Record<string, Values>>({ tanstack: {}, rjsf: {}, jsonforms: {} })
  useEffect(() => { getSpec("showcase", "globex").then(setSpec).catch((e) => setError(e.message)) }, [])
  useEffect(() => setValues({ tanstack: {}, rjsf: {}, jsonforms: {} }), [widget])

  if (!item) return <p className="p-6 text-destructive">Unknown widget “{widget}”.</p>
  const set = (k: string) => (v: Values) => setValues((s) => ({ ...s, [k]: v }))

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-6">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold tracking-tight">{item.label}</h1>
          <Badge variant={item.status === "ready" ? "default" : "outline"}>{item.status}</Badge>
          <a href={docUrl(item.slug)} target="_blank" rel="noreferrer" className="text-sm text-muted-foreground underline">shadcn docs</a>
        </div>
        {item.note && <p className="text-sm text-muted-foreground">{item.note}</p>}
      </header>

      {!item.field && (
        <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          Not in the registry yet. To add it: a widget name in <code>WIDGETS</code> (layers.py) with the Pydantic type it can render, a field in the <code>showcase</code> model, then a renderer in each of the three libraries.
        </div>
      )}
      {item.field && error && <p role="alert" className="text-destructive">Could not load ({error}). Is the backend running?</p>}
      {item.field && spec && (
        <div className="grid gap-4 md:grid-cols-3">
          {(["tanstack", "rjsf", "jsonforms"] as const).map((r) => {
            const one = pickField(spec, item.field!)
            const common = { schema: one.schema, uischema: one.uischema, value: values[r], onChange: set(r) }
            return (
              <section key={r} className="min-w-0 space-y-2">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{r === "tanstack" ? "TanStack Form" : r === "rjsf" ? "RJSF" : "JSON Forms"}</h2>
                <div className="rounded-lg border bg-card p-4">
                  {r === "tanstack" && <TanstackFormRenderer {...common} />}
                  {r === "rjsf" && <RjsfRenderer {...common} rjsf={one.rjsf} />}
                  {r === "jsonforms" && <JsonFormsRenderer {...common} />}
                </div>
                <pre className="overflow-auto rounded-md bg-muted/50 p-2 font-mono text-xs">{JSON.stringify(values[r], null, 1)}</pre>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
