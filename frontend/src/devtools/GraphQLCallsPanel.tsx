// TanStack DevTools plugin panel: live log of the GraphQL operations the app sends.
// Fed by src/lib/graphql-devtools.ts (localStorage history + same-origin BroadcastChannel).
// Layout: filter bar, call list on the left, then Query/Variables | Result, like GraphiQL.
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Check, Copy, Play, Search, Terminal, Zap } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { operationName, recordGraphQLCall, type GraphQLCall } from "@/lib/graphql-devtools"

const KEY = "graphql-devtools.calls"
const CHANNEL = "graphql-devtools"
const LIMIT = 50

type Kind = "query" | "mutation"

function readCalls(): GraphQLCall[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as GraphQLCall[]
  } catch {
    return []
  }
}

function kindOf(call: GraphQLCall): Kind {
  return /^\s*mutation\b/.test(call.query) ? "mutation" : "query"
}

const KIND_COLOR = {
  query: "text-sky-700 dark:text-sky-400",
  mutation: "text-amber-700 dark:text-amber-400",
} as const

function KindIcon({ kind, className }: { kind: Kind; className?: string }) {
  const Icon = kind === "mutation" ? Zap : Search
  return <Icon aria-hidden className={cn("size-3 shrink-0", KIND_COLOR[kind], className)} />
}

const JSON_TOKENS = /("(?:\\.|[^"\\])*")(\s*:)?|(-?\b\d+(?:\.\d+)?\b)|\b(true|false|null)\b|([{}[\],:])/g

function highlightGraphQL(text: string): ReactNode[] {
  const tokens = /(#[^\n]*)|("(?:\\.|[^"\\])*")|(\$[A-Za-z_]\w*)|\b(query|mutation|subscription|fragment|on|true|false|null)\b|(-?\b\d+(?:\.\d+)?\b)|([{}()[\]:!,=])/g
  const out: ReactNode[] = []
  let last = 0
  for (const match of text.matchAll(tokens)) {
    const index = match.index ?? 0
    if (index > last) out.push(text.slice(last, index))
    const token = match[0]
    const cls = match[1] ? "text-muted-foreground italic"
      : match[2] ? "text-emerald-700 dark:text-emerald-400"
      : match[3] ? "text-sky-700 dark:text-sky-400"
      : match[4] ? "font-semibold text-violet-700 dark:text-violet-400"
      : match[5] ? "text-amber-700 dark:text-amber-400"
      : "text-muted-foreground"
    out.push(<span key={index} className={cls}>{token}</span>)
    last = index + token.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

function highlightJSON(text: string): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  for (const match of text.matchAll(JSON_TOKENS)) {
    const index = match.index ?? 0
    if (index > last) out.push(text.slice(last, index))
    const token = match[0]
    const cls = match[1] ? (match[2] ? "text-sky-700 dark:text-sky-400" : "text-emerald-700 dark:text-emerald-400")
      : match[3] ? "text-amber-700 dark:text-amber-400"
      : match[4] ? "text-violet-700 dark:text-violet-400"
      : "text-muted-foreground"
    out.push(<span key={index} className={cls}>{token}</span>)
    last = index + token.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

function CopyButton({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      aria-label={`Copy ${label.toLowerCase()}`}
      title={`Copy ${label.toLowerCase()}`}
      className="text-muted-foreground hover:text-foreground"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1200)
        })
      }}
    >
      {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
    </button>
  )
}

function Detail({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <div className="mb-1 flex items-center gap-1">
        <span className="font-mono text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</span>
        <CopyButton label={label} text={text} />
      </div>
      <pre className="max-h-40 overflow-auto rounded-md border bg-background/60 p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words">
        {highlightJSON(text)}
      </pre>
    </div>
  )
}

function EditableDetail({ label, text, onChange, lang }: {
  label: string
  text: string
  onChange: (value: string) => void
  lang: "graphql" | "json"
}) {
  const overlay = useRef<HTMLPreElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const pre = overlay.current
    const textarea = area.current
    if (!pre || !textarea) return
    const sync = () => { pre.scrollTop = textarea.scrollTop; pre.scrollLeft = textarea.scrollLeft }
    if (typeof requestAnimationFrame === "function") {
      const frame = requestAnimationFrame(sync)
      return () => cancelAnimationFrame(frame)
    }
    sync()
  }, [text])
  return (
    <div>
      <div className="mb-1 flex items-center gap-1">
        <span className="font-mono text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</span>
        <span className="rounded border px-1 text-[9px] text-muted-foreground">editable</span>
        <CopyButton label={label} text={text} />
      </div>
      <div className="relative">
        {/* Highlighted layer under a transparent textarea: editable text keeps its colors. */}
        <pre
          ref={overlay}
          aria-hidden
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-md border border-transparent p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words"
        >
          {lang === "graphql" ? highlightGraphQL(text) : highlightJSON(text)}{"\n"}
        </pre>
        <textarea
          ref={area}
          aria-label={label}
          value={text}
          onChange={(event) => onChange(event.target.value)}
          onScroll={(event) => {
            const pre = overlay.current
            if (!pre) return
            pre.scrollTop = event.currentTarget.scrollTop
            pre.scrollLeft = event.currentTarget.scrollLeft
          }}
          spellCheck={false}
          className="relative h-32 w-full resize-y rounded-md border bg-background/60 p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words text-transparent caret-foreground selection:bg-primary/20 selection:text-foreground"
        />
      </div>
    </div>
  )
}

const KINDS: { id: "all" | Kind; label: string }[] = [
  { id: "all", label: "All" },
  { id: "query", label: "Query" },
  { id: "mutation", label: "Mutation" },
]

function curlCommand(query: string, variables: unknown): string {
  const url = import.meta.env.VITE_GRAPHQL_URL
    ? new URL(import.meta.env.VITE_GRAPHQL_URL, window.location.origin).toString()
    : "http://localhost:8001/graphql"
  const quoted = (value: string) => "'" + value.replace(/'/g, "'\\''") + "'"
  const body = JSON.stringify({ query, variables })
  return [
    "curl -s " + quoted(url),
    "  -H 'Content-Type: application/json'",
    "  -d " + quoted(body),
  ].join(" \\\n")
}

function parseVariables(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = text.trim() ? JSON.parse(text) : {}
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null
  } catch {
    return null
  }
}

export function GraphQLCallsPanel() {
  const [calls, setCalls] = useState<GraphQLCall[]>(readCalls)
  const [selected, setSelected] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [kind, setKind] = useState<"all" | Kind>("all")
  const [edits, setEdits] = useState<Record<string, { query?: string; variables?: string }>>({})
  const [running, setRunning] = useState(false)
  const [runError, setRunError] = useState<string | null>(null)
  const [copiedCurl, setCopiedCurl] = useState(false)
  const pinned = useRef(false)

  function setEdit(id: string, key: "query" | "variables", value: string) {
    setEdits((prev) => ({ ...prev, [id]: { ...prev[id], [key]: value } }))
  }

  async function run(queryText: string, variablesText: string) {
    setRunError(null)
    if (!queryText.trim()) {
      setRunError("Query is empty")
      return
    }
    const variables = parseVariables(variablesText)
    if (!variables) {
      setRunError("Variables are not valid JSON (truncated?)")
      return
    }
    setRunning(true)
    const started = performance.now()
    try {
      const res = await fetch(import.meta.env.VITE_GRAPHQL_URL ?? "/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: queryText, variables }),
      })
      const body = (await res.json()) as { data?: unknown; errors?: { message: string }[] }
      const errors = body.errors?.map((error) => error.message)
      pinned.current = false // let the fresh call become the selection
      recordGraphQLCall({
        operation: operationName(queryText), query: queryText, variables,
        response: body.data ?? null, ms: performance.now() - started,
        ok: res.ok && !errors?.length && body.data != null,
        ...(errors?.length ? { errors } : {}),
      })
    } catch (e) {
      setRunError(String(e))
    } finally {
      setRunning(false)
    }
  }

  async function copyCurl() {
    if (!active) return
    setRunError(null)
    const variables = parseVariables(edits[active.id]?.variables ?? active.variables)
    if (!variables) {
      setRunError("Variables are not valid JSON (truncated?)")
      return
    }
    if (!navigator.clipboard) {
      setRunError("Clipboard unavailable")
      return
    }
    try {
      await navigator.clipboard.writeText(curlCommand(edits[active.id]?.query ?? active.query, variables))
      setCopiedCurl(true)
      setTimeout(() => setCopiedCurl(false), 1200)
    } catch {
      setRunError("Could not write to the clipboard")
    }
  }

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return
    const channel = new BroadcastChannel(CHANNEL)
    channel.onmessage = (event: MessageEvent<GraphQLCall>) => {
      setCalls((prev) => [event.data, ...prev].slice(0, LIMIT))
      // Follow the newest call until the user picks one.
      if (!pinned.current) setSelected(event.data.id)
    }
    return () => channel.close()
  }, [])

  // Keep a selection: first call when nothing is selected, first remaining one after Clear/changes.
  useEffect(() => {
    if (selected && calls.some((call) => call.id === selected)) return
    setSelected(calls[0]?.id ?? null)
  }, [calls, selected])

  const counts = { all: calls.length, query: 0, mutation: 0 }
  for (const call of calls) counts[kindOf(call)] += 1

  const needle = search.trim().toLowerCase()
  const visible = calls.filter((call) => {
    if (kind !== "all" && kindOf(call) !== kind) return false
    if (!needle) return true
    return call.operation.toLowerCase().includes(needle)
      || call.query.toLowerCase().includes(needle)
      || call.variables.toLowerCase().includes(needle)
  })
  const active = visible.find((call) => call.id === selected) ?? visible[0] ?? null

  return (
    <div className="flex h-full min-h-0 flex-col bg-background text-foreground">
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <span className="text-sm font-medium">GraphQL Devtools</span>
        <span className="text-xs text-muted-foreground">{calls.length}</span>
        <span className="flex-1" />
        <Button variant="ghost" size="xs" disabled={!active || running} aria-label="Run selected call" onClick={() => { if (active) void run(edits[active.id]?.query ?? active.query, edits[active.id]?.variables ?? active.variables) }}>
          <Play /> Run
        </Button>
        <Button variant="ghost" size="xs" disabled={!active} aria-label="Copy curl command" onClick={() => void copyCurl()}>
          <Terminal /> {copiedCurl ? "Copied" : "curl"}
        </Button>
        <a className="text-xs underline underline-offset-4" href="http://localhost:8001/graphql" target="_blank" rel="noreferrer">
          GraphiQL ↗
        </a>
        <Button variant="ghost" size="xs" onClick={() => { localStorage.removeItem(KEY); pinned.current = false; setCalls([]); setSelected(null); setEdits({}) }}>
          Clear
        </Button>
      </div>
      {calls.length === 0 ? (
        <p className="px-3 py-6 text-xs text-muted-foreground">
          No calls yet. Pick the GraphQL backend in the sidebar, then use the app.
        </p>
      ) : (
        <>
          <div className="flex items-center gap-2 border-b px-3 py-2">
            <Input
              aria-label="Filter calls"
              placeholder="Filter by operation, query or variables…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="h-7 max-w-xs text-xs"
            />
            <div className="flex overflow-hidden rounded-md border text-xs" role="group" aria-label="Operation kind">
              {KINDS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={kind === item.id}
                  onClick={() => setKind(item.id)}
                  className={cn("inline-flex items-center gap-1 px-2 py-1 hover:bg-muted", kind === item.id && "bg-muted font-medium")}
                >
                  {item.id !== "all" && <KindIcon kind={item.id} />}
                  {item.label} <span className="text-muted-foreground">{counts[item.id]}</span>
                </button>
              ))}
            </div>
            {runError && <span className="truncate text-[10px] text-destructive">{runError}</span>}
          </div>
          <div className="flex min-h-0 flex-1">
            <ol className="w-56 shrink-0 overflow-auto border-r">
              {visible.map((call) => {
                const kind = kindOf(call)
                return (
                  <li key={call.id} className="border-b last:border-b-0">
                    <button
                      type="button"
                      aria-current={active?.id === call.id ? "true" : undefined}
                      className={cn("flex w-full flex-col gap-0.5 px-3 py-2 text-left hover:bg-muted", active?.id === call.id && "bg-muted")}
                      onClick={() => { pinned.current = true; setSelected(call.id) }}
                    >
                      <span className="flex items-center gap-1.5">
                        <KindIcon kind={kind} />
                        <span className={cn("font-mono text-xs font-semibold", KIND_COLOR[kind])}>{call.operation}</span>
                        {!call.ok && <span className="text-[10px] text-destructive">error</span>}
                        <span className="ml-auto font-mono text-[10px] text-muted-foreground">{Math.round(call.ms)} ms</span>
                      </span>
                      <span className="text-[10px] text-muted-foreground">{new Date(call.at).toLocaleTimeString()}</span>
                    </button>
                  </li>
                )
              })}
              {visible.length === 0 && <li className="px-3 py-4 text-xs text-muted-foreground">No calls match this filter.</li>}
            </ol>
            <div className="min-w-0 flex-1 overflow-auto p-3">
              {active ? (
                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="flex min-w-0 flex-col gap-3">
                    <EditableDetail
                      label="Query"
                      text={edits[active.id]?.query ?? active.query}
                      onChange={(value) => setEdit(active.id, "query", value)}
                      lang="graphql"
                    />
                    <EditableDetail
                      label="Variables"
                      text={edits[active.id]?.variables ?? active.variables}
                      onChange={(value) => setEdit(active.id, "variables", value)}
                      lang="json"
                    />
                  </div>
                  <div className="flex min-w-0 flex-col gap-3">
                    {active.response !== undefined && <Detail label="Result" text={active.response} />}
                    {active.errors?.length ? <Detail label="Errors" text={JSON.stringify(active.errors, null, 2)} /> : null}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">Select a call to see its query, variables and result.</p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
