import type { ReactNode } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

export type DockTab = { id: string; label: string; content: ReactNode }

/** The right-hand column: one place for the inspector, the saved overlay, the value and the spec. */
export function DockPanel({ tabs, defaultTab, value, onValueChange }: {
  tabs: DockTab[]; defaultTab?: string
  /** Controlled tab id (e.g. to jump to the inspector when a field is picked). Omit for uncontrolled. */
  value?: string; onValueChange?: (id: string) => void
}) {
  const state = value !== undefined ? { value, onValueChange: (v: unknown) => onValueChange?.(String(v)) } : { defaultValue: defaultTab ?? tabs[0]?.id }
  return (
    <Tabs {...state} className="min-w-0">
      <TabsList className="w-full">
        {tabs.map((t) => <TabsTrigger key={t.id} value={t.id}>{t.label}</TabsTrigger>)}
      </TabsList>
      {tabs.map((t) => (
        <TabsContent key={t.id} value={t.id} className="mt-3 min-w-0">{t.content}</TabsContent>
      ))}
    </Tabs>
  )
}

export function CodeBlock({ children, label }: { children: string; label: string }) {
  return (
    <pre aria-label={label} className="max-h-[70vh] overflow-auto rounded-lg border bg-muted/50 p-3 font-mono text-xs">{children}</pre>
  )
}
