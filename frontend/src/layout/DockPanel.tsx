import { useState, type ReactNode } from "react"
import { Sidebar, SidebarContent, SidebarHeader } from "@/components/ui/sidebar"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useDetailsPanel, useRegisterDetailsPanel } from "@/layout/details-panel"

export type DockTab = { id: string; label: string; content: ReactNode }

/**
 * The right-hand column: the same shadcn Sidebar shell as the left menu (full height, same tint and border),
 * with tabs for the inspector, the saved overlay, the value and the specs.
 * `value` / `onValueChange` make the active tab controlled (e.g. jump to the inspector when a field is picked).
 */
export function DockPanel({ tabs, value, onValueChange, defaultTab }: {
  tabs: DockTab[]
  value?: string; onValueChange?: (id: string) => void; defaultTab?: string
}) {
  useRegisterDetailsPanel()
  const panel = useDetailsPanel()
  const [local, setLocal] = useState(defaultTab ?? tabs[0]?.id)
  const active = value !== undefined ? value : local
  if (!panel.open) return null
  return (
    // Full window height from the very top on wide screens, like the left menu; stacked under the form on narrow ones.
    <Sidebar side="right" collapsible="none" role="region" aria-label="Details" className="h-svh w-full border-l lg:fixed lg:inset-y-0 lg:right-0 lg:z-30 lg:w-[24rem]">
      <SidebarHeader className="px-4 py-3">
        <div className="text-sm font-semibold">Details</div>
        <div className="text-xs text-muted-foreground">Inspector, overlay, value and specs</div>
      </SidebarHeader>
      <SidebarContent className="px-3 pb-3">
        <Tabs value={active} onValueChange={(v) => { setLocal(String(v)); onValueChange?.(String(v)) }} className="min-w-0 gap-3">
          <TabsList className="h-auto w-full flex-wrap justify-start">
            {tabs.map((t) => <TabsTrigger key={t.id} value={t.id} className="flex-none">{t.label}</TabsTrigger>)}
          </TabsList>
          {tabs.map((t) => <TabsContent key={t.id} value={t.id} className="min-w-0">{t.content}</TabsContent>)}
        </Tabs>
      </SidebarContent>
    </Sidebar>
  )
}

/** One flat layer inside the sidebar: a white well, no extra border. */
export function CodeBlock({ children, label }: { children: string; label: string }) {
  return (
    <pre role="region" tabIndex={0} aria-label={label} className="max-h-[calc(100svh-12rem)] overflow-auto rounded-md bg-background p-3 font-mono text-xs">{children}</pre>
  )
}
