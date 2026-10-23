import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SidebarProvider } from "@/components/ui/sidebar"
import type { FieldCapability, Spec, TypeCapability } from "@/lib/api"
import { FormWorkbench } from "./FormWorkbench"

// The catalogue endpoints and the spec/overlay calls, all mocked: these tests never touch the network.
const mocks = vi.hoisted(() => ({
  getSpec: vi.fn(), getOverlay: vi.fn(), getCodeSchema: vi.fn(), getTypes: vi.fn(), getFields: vi.fn(),
  saveOverlay: vi.fn(), validate: vi.fn(),
}))
vi.mock("@/lib/api", () => mocks)
// The renderers are orthogonal here; the inspector list is what this test exercises.
vi.mock("@/renderers/tanstack", () => ({ TanstackFormRenderer: () => <div data-testid="tanstack" /> }))
vi.mock("@/renderers/rjsf", () => ({ RjsfRenderer: () => <div data-testid="rjsf" /> }))
vi.mock("@/renderers/jsonforms", () => ({ JsonFormsRenderer: () => <div data-testid="jsonforms" /> }))

const entry = (over: Partial<FieldCapability>): FieldCapability => ({
  type: "str", title: null, required: false, status: "editable", widgets: ["input", "textarea", "password"],
  default_widget: "input", overlay: ["label", "help", "hidden", "required", "span", "widget", "placeholder"],
  limits: {}, choices: null, note: "", ...over,
})

const fields: Record<string, FieldCapability> = {
  name: entry({ title: "Name", required: true }),
  address: entry({ type: "union", title: "Address", status: "limited", widgets: [], default_widget: "select", overlay: ["label", "help", "hidden"] }),
  "address.FR.city": entry({ title: "City", path: "address.city", parent: "address", branch: "FR" }),
  "address.FR.has_cedex": entry({ type: "bool", title: "Business address (CEDEX)", widgets: ["checkbox", "switch"], default_widget: "checkbox", overlay: ["label", "help", "hidden", "required", "span", "widget"], path: "address.has_cedex", parent: "address", branch: "FR" }),
  "address.FR.cedex": entry({ title: "CEDEX", path: "address.cedex", parent: "address", branch: "FR" }),
  "address.US.unit": entry({ title: "Unit", path: "address.unit", parent: "address", branch: "US" }),
}

const typeRows: TypeCapability[] = [{
  id: "str", python: "str", json: "string", kind: "string", default_widget: "input",
  widgets: ["input", "textarea", "password"], overlay: ["label", "help", "hidden", "required", "span", "widget", "placeholder"],
  status: "editable", note: "",
}]

const spec: Spec = {
  schema: {
    type: "object",
    properties: { name: { type: "string", title: "Name" }, address: { type: "object", title: "Address" } },
    required: ["name"],
  },
  uischema: { type: "VerticalLayout", elements: [] } as never,
  rjsf: { schema: { type: "object", properties: { name: { type: "string" }, address: { type: "object" } } }, uiSchema: {} },
  version: 1,
}

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset())
  mocks.getSpec.mockResolvedValue(spec)
  mocks.getOverlay.mockResolvedValue({})
  mocks.getCodeSchema.mockResolvedValue(spec.schema)
  mocks.getTypes.mockResolvedValue({ types: typeRows })
  mocks.getFields.mockResolvedValue({ fields })
  mocks.saveOverlay.mockResolvedValue({ version: 2 })
  mocks.validate.mockResolvedValue({ errors: [] })
  // jsdom has no matchMedia; the sidebar shell asks for it.
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
    })),
  })
})

afterEach(cleanup)

describe("FormWorkbench catalogue", () => {
  it("fetches the catalogue once and renders the types table from it", async () => {
    render(<SidebarProvider><FormWorkbench form="address" client="acme" /></SidebarProvider>)
    await screen.findByRole("button", { name: /^edit mode$/i })
    expect(mocks.getTypes).toHaveBeenCalledTimes(1)
    expect(mocks.getFields).toHaveBeenCalledWith("address")
    await userEvent.click(screen.getByRole("tab", { name: "Types" }))
    expect(await screen.findByRole("table", { name: "Type catalogue" })).toBeTruthy()
    expect(screen.getByText("str")).toBeTruthy()
  })

  it("selects a nested catalogue field and saves its dotted overlay key", async () => {
    render(<SidebarProvider><FormWorkbench form="address" client="acme" /></SidebarProvider>)
    await userEvent.click(await screen.findByRole("button", { name: /^edit mode$/i }))
    await userEvent.click(await screen.findByRole("tab", { name: "Inspector" }))
    await userEvent.click(await screen.findByRole("button", { name: /^CEDEX/ }))
    await userEvent.type(await screen.findByLabelText("Label"), "CEDEX code")
    await userEvent.tab()
    await waitFor(() => expect(mocks.saveOverlay).toHaveBeenCalledWith("acme", "address", {
      fields: { "address.cedex": { label: "CEDEX code" } },
    }))
  })
})
