// The type catalogue as a table: one row per Pydantic type, straight from GET /api/types.
import { Badge } from "@/components/ui/badge"
import type { TypeCapability } from "@/lib/api"

export function TypesTable({ types }: { types: TypeCapability[] }) {
  if (!types.length) return <p className="text-sm text-muted-foreground">The type catalogue is empty.</p>
  return (
    <div className="max-h-[calc(100svh-12rem)] overflow-auto rounded-md border bg-background">
      <table className="w-full border-collapse text-left text-xs" aria-label="Type catalogue">
        <thead className="sticky top-0 bg-muted">
          <tr>
            <th scope="col" className="px-2 py-1.5 font-semibold">Type</th>
            <th scope="col" className="px-2 py-1.5 font-semibold">Default</th>
            <th scope="col" className="px-2 py-1.5 font-semibold">Widgets</th>
            <th scope="col" className="px-2 py-1.5 font-semibold">Status</th>
          </tr>
        </thead>
        <tbody>
          {types.map((t) => (
            <tr key={t.id} className="border-t align-top">
              <th scope="row" className="px-2 py-1.5 font-normal">
                <span className="font-mono">{t.id}</span>
                <span className="block text-[10px] text-muted-foreground">{t.python} · {t.json}</span>
              </th>
              <td className="px-2 py-1.5">
                {t.default_widget ? <code className="rounded bg-muted px-1 py-0.5">{t.default_widget}</code> : <span className="text-muted-foreground">none</span>}
              </td>
              <td className="px-2 py-1.5">
                {t.widgets.length
                  ? <span className="flex flex-wrap gap-1">{t.widgets.map((w) => <span key={w} className="rounded bg-muted px-1 py-0.5">{w}</span>)}</span>
                  : <span className="text-muted-foreground">none</span>}
              </td>
              <td className="px-2 py-1.5">
                <Badge variant={t.status === "editable" ? "default" : "outline"}>{t.status}</Badge>
                <span className="mt-1 block text-[10px] text-muted-foreground">{t.overlay.join(", ")}</span>
                {t.note && <span className="mt-1 block text-[10px] text-muted-foreground">{t.note}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
