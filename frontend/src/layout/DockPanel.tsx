import type { ReactNode } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

export type DockTab = { id: string; label: string; content: ReactNode }

/** The right-hand column: one place for the inspector, the saved overlay, the value and the spec. */
export function DockPanel({ tabs, defaultTab }: { tabs: DockTab[]; defaultTab?: string }) {
  return (
    <Tabs defaultValue={defaultTab ?? tabs[0]?.id} className="min-w-0">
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
