import { Link, useRouterState } from "@tanstack/react-router"
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem,
} from "@/components/ui/sidebar"

// One show-case page per form library, all fed the same Pydantic "showcase" model.
export const SHOWCASES = [
  { id: "tanstack", label: "TanStack Form", hint: "copied from Prefect, shadcn" },
  { id: "rjsf", label: "RJSF", hint: "@rjsf/shadcn theme" },
  { id: "jsonforms", label: "JSON Forms", hint: "custom shadcn renderers" },
] as const

const EDITORS = ["registration", "feedback", "nasty"]

export function AppSidebar() {
  const path = useRouterState({ select: (s) => s.location.pathname })
  return (
    <Sidebar>
      <SidebarHeader className="px-4 py-3">
        <div className="text-sm font-semibold">Form Layers</div>
        <div className="text-xs text-muted-foreground">Pydantic to shadcn forms</div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Show-case form</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {SHOWCASES.map((s) => (
                <SidebarMenuItem key={s.id}>
                  <SidebarMenuButton isActive={path === `/show-case-form/${s.id}`}
                    render={<Link to="/show-case-form/$renderer" params={{ renderer: s.id }} />}>
                    <span>{s.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Edit overlays (acme)</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {EDITORS.map((f) => (
                <SidebarMenuItem key={f}>
                  <SidebarMenuButton isActive={path === `/f/${f}/acme`}
                    render={<Link to="/f/$form/$client" params={{ form: f, client: "acme" }} />}>
                    <span className="font-mono text-xs">{f}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  )
}
