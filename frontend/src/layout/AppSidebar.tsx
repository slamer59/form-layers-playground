import { Link, useRouterState } from "@tanstack/react-router"
import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { WIDGET_ITEMS } from "@/lib/widgets"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarInput, SidebarMenu, SidebarMenuButton, SidebarMenuItem,
} from "@/components/ui/sidebar"
import { ApiTransportToggle } from "@/layout/ApiTransportToggle"

// One show-case page per form library, all fed the same Pydantic "showcase" model.
export const SHOWCASES = [
  { id: "tanstack", label: "TanStack Form", hint: "copied from Prefect, shadcn" },
  { id: "rjsf", label: "RJSF", hint: "@rjsf/shadcn theme" },
  { id: "jsonforms", label: "JSON Forms", hint: "custom shadcn renderers" },
] as const

const EDITORS = ["registration", "feedback", "nasty"]

// Hand-built shadcn-style components that shadcn itself does not ship.
const CUSTOM = [
  { label: "Address · per country", render: <Link to="/f/$form/$client" params={{ form: "address", client: "acme" }} />, href: "/f/address/acme" },
  { label: "Stepper · side bar", render: <Link to="/stepper/$variant" params={{ variant: "side" }} />, href: "/stepper/side" },
  { label: "Stepper · top, draggable", render: <Link to="/stepper/$variant" params={{ variant: "top" }} />, href: "/stepper/top" },
]

export function AppSidebar() {
  const path = useRouterState({ select: (s) => s.location.pathname })
  const [q, setQ] = useState("")
  const match = (label: string) => label.toLowerCase().includes(q.trim().toLowerCase())
  const showcases = SHOWCASES.filter((s) => match(s.label))
  const widgets = WIDGET_ITEMS.filter((w) => match(w.label) || match(w.slug))
  const editors = EDITORS.filter(match)
  const custom = CUSTOM.filter((c) => match(c.label))
  return (
    <Sidebar>
      <nav aria-label="Main menu" className="flex min-h-0 flex-1 flex-col">
      <SidebarHeader className="px-4 py-3">
        <div className="text-sm font-semibold">Form Layers</div>
        <div className="text-xs text-muted-foreground">Pydantic to shadcn forms</div>
        <SidebarInput aria-label="Search the menu" placeholder="Search widgets, libraries…" value={q} onChange={(e) => setQ(e.target.value)} className="mt-2" />
      </SidebarHeader>
      <SidebarContent>
        {showcases.length > 0 && <SidebarGroup>
          <SidebarGroupLabel>Show-case form</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {showcases.map((s) => (
                <SidebarMenuItem key={s.id}>
                  <SidebarMenuButton isActive={path === `/show-case-form/${s.id}`}
                    render={<Link to="/show-case-form/$renderer" params={{ renderer: s.id }} />}>
                    <span>{s.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>}
        {editors.length > 0 && <SidebarGroup>
          <SidebarGroupLabel>Forms · edit as acme</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {editors.map((f) => (
                <SidebarMenuItem key={f}>
                  <SidebarMenuButton isActive={path === `/f/${f}/acme`}
                    render={<Link to="/f/$form/$client" params={{ form: f, client: "acme" }} />}>
                    <span className="font-mono text-xs">{f}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>}
        {custom.length > 0 && <SidebarGroup>
          <SidebarGroupLabel>Custom shadcn widgets</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {custom.map((c) => (
                <SidebarMenuItem key={c.href}>
                  <SidebarMenuButton isActive={path === c.href} render={c.render}>
                    <span>{c.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>}
        {widgets.length > 0 && <SidebarGroup>
          <SidebarGroupLabel>shadcn form widgets</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {widgets.map((w) => (
                <SidebarMenuItem key={w.slug}>
                  <SidebarMenuButton isActive={path === `/widgets/${w.slug}`}
                    render={<Link to="/widgets/$widget" params={{ widget: w.slug }} />}>
                    <span>{w.label}</span>
                    {w.status !== "ready" && <Badge variant="outline" className="ml-auto text-[10px]">{w.status}</Badge>}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>}
        {showcases.length + widgets.length + editors.length + custom.length === 0 && <p className="px-4 py-2 text-sm text-muted-foreground">Nothing matches “{q}”.</p>}
      </SidebarContent>
      </nav>
      <SidebarFooter className="p-0">
        <ApiTransportToggle />
      </SidebarFooter>
    </Sidebar>
  )
}
