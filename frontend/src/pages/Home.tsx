import { Link } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { listForms } from "@/lib/api"

const BLURB: Record<string, string> = {
  registration: "Flat form with a dependent field: ticking \"I have allergies\" reveals and requires the list.",
  feedback: "Rating slider and free text. Small, good for checking labels and limits per client.",
  nasty: "Nested models, a discriminated union, list of models, dict, recursive tree.",
}

export function Home() {
  const [data, setData] = useState<{ forms: string[]; clients: string[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { listForms().then(setData).catch((e) => setError(String(e.message))) }, [])

  return (
    <div className="mx-auto max-w-4xl space-y-8 p-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Form Layers Playground</h1>
        <p className="max-w-prose text-muted-foreground">
          Every page below is built from a Pydantic model plus YAML overlays. Open a form for a client, switch renderer, then turn on edit mode to change a field.
        </p>
      </header>
      {error && <p role="alert" className="text-destructive">Backend not reachable ({error}). Start it with <code>bun run dev</code>.</p>}
      {!data && !error && <p className="text-muted-foreground">Loading forms…</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {data?.forms.map((form) => (
          <Card key={form}>
            <CardHeader>
              <CardTitle className="font-mono">{form}</CardTitle>
              <CardDescription>{BLURB[form] ?? "Pydantic model"}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {data.clients.map((client) => (
                <Link key={client} to="/f/$form/$client" params={{ form, client }}>
                  <Badge variant="outline" className="cursor-pointer px-3 py-1 text-sm hover:bg-accent">{client}</Badge>
                </Link>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
