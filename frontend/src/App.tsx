import { createRootRoute, createRoute, createRouter, Outlet, redirect, RouterProvider } from "@tanstack/react-router"
import { PanelRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { DetailsPanelProvider, useDetailsPanel } from "@/layout/details-panel"
import { AppSidebar } from "@/layout/AppSidebar"
import { FormPage } from "@/pages/FormPage"
import { Showcase } from "@/pages/Showcase"
import { WidgetPage } from "@/pages/WidgetPage"

function TopBar() {
  const { open, setOpen, available } = useDetailsPanel()
  return (
    <header className="flex h-12 items-center border-b px-3">
      <SidebarTrigger />
      {available && !open && (
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setOpen(true)} aria-label="Show details panel">
          <PanelRight /> Details
        </Button>
      )}
    </header>
  )
}

const root = createRootRoute({
  component: () => (
    <DetailsPanelProvider>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset>
          <TopBar />
          <Outlet />
        </SidebarInset>
      </SidebarProvider>
    </DetailsPanelProvider>
  ),
})
const home = createRoute({
  getParentRoute: () => root, path: "/",
  beforeLoad: () => { throw redirect({ to: "/show-case-form/$renderer", params: { renderer: "tanstack" } }) },
})
const showcase = createRoute({ getParentRoute: () => root, path: "/show-case-form/$renderer", component: Showcase })
const widgetRoute = createRoute({ getParentRoute: () => root, path: "/widgets/$widget", component: WidgetPage })
const formRoute = createRoute({ getParentRoute: () => root, path: "/f/$form/$client", component: FormPage })
const router = createRouter({ routeTree: root.addChildren([home, showcase, widgetRoute, formRoute]) })

export default function App() {
  return <RouterProvider router={router} />
}
