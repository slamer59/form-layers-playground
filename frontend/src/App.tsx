import { createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router"
import { FormPage } from "@/pages/FormPage"
import { Home } from "@/pages/Home"

const root = createRootRoute({ component: () => <Outlet /> })
const home = createRoute({ getParentRoute: () => root, path: "/", component: Home })
const formRoute = createRoute({ getParentRoute: () => root, path: "/f/$form/$client", component: FormPage })
const router = createRouter({ routeTree: root.addChildren([home, formRoute]) })

export default function App() {
  return <RouterProvider router={router} />
}
