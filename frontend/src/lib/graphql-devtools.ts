// Dev-only feed for the Vite DevTools "GraphQL calls" panel.
// Every operation the app sends is written to a small localStorage ring and broadcast on a
// same-origin BroadcastChannel, so the panel can show history even when opened late.
// Query, variables and response are stored as (size-bounded) pretty JSON text.
export type GraphQLCall = {
  id: string
  at: string
  operation: string
  query: string
  variables: string
  response?: string
  ms: number
  ok: boolean
  errors?: string[]
}

export type GraphQLCallInput = {
  operation: string
  query: string
  variables: Record<string, unknown>
  response?: unknown
  ms: number
  ok: boolean
  errors?: string[]
}

const KEY = "graphql-devtools.calls"
const LIMIT = 50
const MAX_TEXT = 16_000
const CHANNEL = "graphql-devtools"

let channel: BroadcastChannel | null | undefined

function bus(): BroadcastChannel | null {
  if (channel !== undefined) return channel
  channel = import.meta.env.DEV && typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL) : null
  // Node's BroadcastChannel keeps the event loop alive; the DOM type has no unref.
  ;(channel as (BroadcastChannel & { unref?: () => void }) | null)?.unref?.()
  return channel
}

function bounded(value: unknown): string {
  try {
    const text = JSON.stringify(value, null, 2) ?? String(value)
    return text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) + "\n… truncated" : text
  } catch {
    return String(value)
  }
}

export function operationName(query: string): string {
  return /\b(?:query|mutation|subscription)\s+([A-Za-z_]\w*)/.exec(query)?.[1] ?? "anonymous"
}

export function recordGraphQLCall(input: GraphQLCallInput): void {
  if (!import.meta.env.DEV) return
  const entry: GraphQLCall = {
    id: crypto.randomUUID?.() ?? String(Date.now()),
    at: new Date().toISOString(),
    operation: input.operation,
    query: input.query.trim(),
    variables: bounded(input.variables),
    ...(input.response === undefined ? {} : { response: bounded(input.response) }),
    ms: input.ms,
    ok: input.ok,
    ...(input.errors?.length ? { errors: input.errors } : {}),
  }
  try {
    const history = JSON.parse(localStorage.getItem(KEY) ?? "[]") as GraphQLCall[]
    localStorage.setItem(KEY, JSON.stringify([entry, ...history].slice(0, LIMIT)))
  } catch {
    // storage full or values not serialisable: the live channel still delivers the call
  }
  bus()?.postMessage(entry)
}
