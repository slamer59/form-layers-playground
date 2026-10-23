import { createRootRoute, createRoute, createRouter, Outlet, redirect, RouterProvider } from "@tanstack/react-router"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { AppSidebar } from "@/layout/AppSidebar"
import { FormPage } from "@/pages/FormPage"
import { Showcase } from "@/pages/Showcase"
import { WidgetPage } from "@/pages/WidgetPage"

const root = createRootRoute({
  component: () => (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <header className="flex h-12 items-center border-b px-3"><SidebarTrigger /></header>
        <Outlet />
      </SidebarInset>
    </SidebarProvider>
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
