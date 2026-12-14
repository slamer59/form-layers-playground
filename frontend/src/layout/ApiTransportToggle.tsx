// REST <-> GraphQL for the whole UI, persisted; reloading guarantees every page refetches.
import { useState } from "react"
import { Switch } from "@/components/ui/switch"
import { getTransport, setTransport, type Transport } from "@/lib/api"

export function ApiTransportToggle() {
  const [transport, set] = useState<Transport>(getTransport)
  const graphql = transport === "graphql"
  return (
    <aside aria-label="API backend" className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
      <div className="min-w-0">
        <div className="font-medium">API backend</div>
        <div className="truncate text-muted-foreground">{graphql ? "GraphQL · :8001" : "REST · :8000"}</div>
      </div>
      <Switch
        aria-label="Use the GraphQL backend"
        checked={graphql}
        onCheckedChange={(checked) => {
          const next: Transport = checked ? "graphql" : "rest"
          setTransport(next)
          set(next)
          window.location.reload()
        }}
      />
    </aside>
  )
}
