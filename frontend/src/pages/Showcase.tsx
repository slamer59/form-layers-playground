import { useParams } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { getSpec, type Spec } from "@/lib/api"
import { SHOWCASES } from "@/layout/AppSidebar"
import { JsonFormsRenderer } from "@/renderers/jsonforms"
import { RjsfRenderer } from "@/renderers/rjsf"
import { TanstackFormRenderer } from "@/renderers/tanstack"

// Default UI of every widget in the registry, no overlay (the "globex" client has none for this form).
const FORM = "showcase"
const CLIENT = "globex"

export function Showcase() {
  const { renderer } = useParams({ strict: false }) as { renderer: string }
  const meta = SHOWCASES.find((s) => s.id === renderer)
  const [spec, setSpec] = useState<Spec | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [value, setValue] = useState<Record<string, unknown>>({})
  const [epoch, setEpoch] = useState(0)

  useEffect(() => { getSpec(FORM, CLIENT).then(setSpec).catch((e) => setError(e.message)) }, [])
  if (!meta) return <p className="p-6 text-destructive">Unknown show-case “{renderer}”.</p>
  if (error) return <p role="alert" className="p-6 text-destructive">Could not load the show-case ({error}). Is the backend running?</p>
  if (!spec) return <p className="p-6 text-muted-foreground">Loading…</p>

  const common = { schema: spec.schema, uischema: spec.uischema, value, onChange: setValue }
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="min-w-0 space-y-4">
        <header className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">{meta.label}</h1>
            <p className="text-sm text-muted-foreground">Every widget of the registry with its default shadcn UI ({meta.hint}).</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => { setValue({}); setEpoch((n) => n + 1) }}>Reset</Button>
        </header>
        <div key={`${renderer}-${epoch}`} className="rounded-lg border bg-card p-4">
          {renderer === "tanstack" && <TanstackFormRenderer {...common} />}
          {renderer === "rjsf" && <RjsfRenderer {...common} rjsf={spec.rjsf} />}
          {renderer === "jsonforms" && <JsonFormsRenderer {...common} />}
        </div>
      </section>
      <aside className="min-w-0 lg:sticky lg:top-6 lg:self-start">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Current value</h2>
        <pre className="max-h-[70vh] overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs">{JSON.stringify(value, null, 2)}</pre>
      </aside>
    </div>
  )
}
