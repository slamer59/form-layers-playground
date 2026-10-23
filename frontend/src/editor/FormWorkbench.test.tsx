import { cleanup, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SidebarProvider } from "@/components/ui/sidebar"
import type { FieldCapability, Spec, TypeCapability } from "@/lib/api"
import { FormWorkbench } from "./FormWorkbench"
import type { LayoutRow } from "./layout"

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

describe("FormWorkbench nested layout", () => {
  const saved = { layout: [{ columns: 2, fields: ["name", "address"] }] }
  const open = async () => {
    render(<SidebarProvider><FormWorkbench form="address" client="acme" /></SidebarProvider>)
    await userEvent.click(await screen.findByRole("button", { name: /^edit mode$/i }))
  }

  it("PUTs one layout with dotted nested keys, leaving the top-level row alone", async () => {
    mocks.getOverlay.mockResolvedValue(saved)
    await open()
    const row = screen.getByRole("region", { name: "address · 1" })
    await userEvent.click(within(row).getByRole("button", { name: "3" }))
    await waitFor(() => expect(mocks.saveOverlay).toHaveBeenCalledTimes(1))
    const body = mocks.saveOverlay.mock.calls[0][2] as { layout: LayoutRow[]; nested_layouts?: unknown }
    expect(body).not.toHaveProperty("nested_layouts")
    expect(body.layout[0]).toEqual({ columns: 2, fields: ["name", "address"] })
    expect(body.layout.slice(1)).toEqual([
      { columns: 3, fields: ["address.city"] },
      { columns: 1, fields: ["address.has_cedex"] },
      { columns: 1, fields: ["address.cedex"] },
      { columns: 1, fields: ["address.unit"] },
    ])
  })

  it("keeps the previous overlay and shows the 422 reasons", async () => {
    mocks.getOverlay.mockResolvedValue(saved)
    mocks.saveOverlay.mockRejectedValueOnce(Object.assign(new Error("422"), {
      status: 422, body: { detail: ["layout[1]: field 'address.city' is already in two rows (row 0)"] },
    }))
    await open()
    await userEvent.click(within(screen.getByRole("region", { name: "address · 1" })).getByRole("button", { name: "3" }))
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("layout[1]: field 'address.city' is already in two rows")
    await waitFor(() =>
      expect(within(screen.getByRole("region", { name: "address · 1" })).getByRole("button", { name: "1" }).getAttribute("aria-pressed")).toBe("true"))
    expect(mocks.getOverlay).toHaveBeenCalledTimes(1)
  })

  it("writes a nested span under its dotted key and reflows only that object", async () => {
    mocks.getOverlay.mockResolvedValue({
      layout: [{ columns: 2, fields: ["name", "address"] }, { columns: 2, fields: ["address.city", "address.cedex"] }],
    })
    await open()
    await userEvent.click(screen.getByRole("button", { name: "city" }))
    const width = screen.getByRole("group", { name: "Width of address.city" })
    await userEvent.click(within(width).getAllByRole("button")[1])
    await waitFor(() => expect(mocks.saveOverlay).toHaveBeenCalledTimes(1))
    const body = mocks.saveOverlay.mock.calls[0][2] as { layout: LayoutRow[]; fields: Record<string, unknown> }
    expect(body.fields).toEqual({ "address.city": { span: 2 } })
    expect(body.layout).toEqual([
      { columns: 2, fields: ["name", "address"] },
      { columns: 2, fields: ["address.city"] },
      { columns: 2, fields: ["address.cedex"] },
      { columns: 1, fields: ["address.has_cedex"] },
      { columns: 1, fields: ["address.unit"] },
    ])
  })
})
