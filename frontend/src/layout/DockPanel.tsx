import { ChevronDown, PanelRightClose } from "lucide-react"
import { useEffect, useState, type ReactNode } from "react"
import { Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader } from "@/components/ui/sidebar"
import { Button } from "@/components/ui/button"
import { useDetailsPanel, useRegisterDetailsPanel } from "@/layout/details-panel"
import { cn } from "@/lib/utils"

export type DockTab = { id: string; label: string; content: ReactNode }

// Sections open at first load; the rest are one click away.
const OPEN_BY_DEFAULT = new Set(["inspector", "overlay", "value"])

/**
 * The right-hand column. It is the same shadcn Sidebar as the left menu (same tint, border and group
 * labels), one group per section: inspector, saved overlay, value, UI schema, JSON Schema.
 * `value` names a section to open and scroll to (e.g. the inspector when a field is picked).
 */
export function DockPanel({ tabs, value }: {
  tabs: DockTab[]
  value?: string; onValueChange?: (id: string) => void; defaultTab?: string
}) {
  useRegisterDetailsPanel()
  const panel = useDetailsPanel()
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const isOpen = (id: string) => open[id] ?? OPEN_BY_DEFAULT.has(id)
  useEffect(() => {
    if (!value) return
    setOpen((o) => ({ ...o, [value]: true }))
    document.getElementById(`dock-${value}`)?.scrollIntoView?.({ block: "nearest" })
  }, [value])

  if (!panel.open) return null
  return (
    // Full window height from the very top on wide screens, like the left menu; stacked under the form on narrow ones.
    <Sidebar side="right" collapsible="none" className="h-svh w-full border-l lg:fixed lg:inset-y-0 lg:right-0 lg:z-30 lg:w-[24rem]" aria-label="Details">
      <SidebarHeader className="flex-row items-start justify-between px-4 py-3">
        <div>
          <div className="text-sm font-semibold">Details</div>
          <div className="text-xs text-muted-foreground">Inspector, overlay, value and specs</div>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Hide details panel" onClick={() => panel.setOpen(false)}><PanelRightClose /></Button>
      </SidebarHeader>
      <SidebarContent>
        {tabs.map((t) => (
          <SidebarGroup key={t.id} id={`dock-${t.id}`}>
            <SidebarGroupLabel
              render={<button type="button" aria-expanded={isOpen(t.id)} onClick={() => setOpen((o) => ({ ...o, [t.id]: !isOpen(t.id) }))} />}
              className="w-full justify-between hover:bg-sidebar-accent"
            >
              {t.label}
              <ChevronDown className={cn("transition-transform", !isOpen(t.id) && "-rotate-90")} aria-hidden />
            </SidebarGroupLabel>
            {isOpen(t.id) && <SidebarGroupContent className="min-w-0 px-2 pb-2">{t.content}</SidebarGroupContent>}
          </SidebarGroup>
        ))}
      </SidebarContent>
    </Sidebar>
  )
}

/** One flat layer inside the sidebar: a white well, no extra border. */
export function CodeBlock({ children, label }: { children: string; label: string }) {
  return (
    <pre aria-label={label} className="max-h-80 overflow-auto rounded-md bg-background p-3 font-mono text-xs">{children}</pre>
  )
}
