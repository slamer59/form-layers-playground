import { createRootRoute, createRoute, createRouter, Outlet, redirect, RouterProvider } from "@tanstack/react-router"
import { TanStackDevtools } from "@tanstack/react-devtools"
import { PanelRight, PanelRightClose } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { DetailsPanelProvider, useDetailsPanel } from "@/layout/details-panel"
import { AppSidebar } from "@/layout/AppSidebar"
import { GraphQLCallsPanel } from "@/devtools/GraphQLCallsPanel"
import { FormPage } from "@/pages/FormPage"
import { Showcase } from "@/pages/Showcase"
import { StepperPage } from "@/pages/StepperPage"
import { WidgetPage } from "@/pages/WidgetPage"

function TopBar() {
  const { open, setOpen, available } = useDetailsPanel()
  return (
    // Same place open or closed: the right end of the content, next to the panel (mirror of the left menu toggle).
    <header className={cn("flex h-12 items-center border-b px-3", available && open && "lg:pr-[calc(24rem+0.75rem)]")}>
      <SidebarTrigger />
      {available && (
        <Button variant="ghost" size="icon-sm" className="ml-auto" onClick={() => setOpen(!open)}
          aria-label={open ? "Hide details panel" : "Show details panel"} aria-pressed={open}>
          {open ? <PanelRightClose /> : <PanelRight />}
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
const stepperRoute = createRoute({ getParentRoute: () => root, path: "/stepper/$variant", component: StepperPage })
const router = createRouter({ routeTree: root.addChildren([home, showcase, widgetRoute, formRoute, stepperRoute]) })

export default function App() {
  return (
    <>
      <RouterProvider router={router} />
      {import.meta.env.DEV && (
        <TanStackDevtools plugins={[{ id: "graphql", name: "GraphQL Devtools", render: <GraphQLCallsPanel /> }]} />
      )}
    </>
  )
}
