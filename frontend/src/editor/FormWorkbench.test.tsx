import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react"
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
// One renderer draws explicit, measurable field hooks; the other two are irrelevant here.
vi.mock("@/renderers/tanstack", () => {
  const FIELDS: [string, string][] = [
    ["name", "Name"],
    ["address", "Address"],
    ["address.city", "City"],
    ["address.has_cedex", "Business address (CEDEX)"],
    ["address.cedex", "CEDEX"],
    ["address.unit", "Unit"],
  ]
  return {
    TanstackFormRenderer: () => (
      <div data-testid="tanstack">
        {FIELDS.map(([key, label]) => (
          <div key={key} data-field-key={key}>
            <label>{label}<input aria-label={`${label} value`} /></label>
          </div>
        ))}
      </div>
    ),
  }
})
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

// buildIndex only learns the dotted keys from the uischema's nested Controls (options.detail),
// exactly like the server's resolved uischema for a union field.
const spec: Spec = {
  schema: {
    type: "object",
    properties: { name: { type: "string", title: "Name" }, address: { type: "object", title: "Address" } },
    required: ["name"],
  },
  uischema: {
    type: "VerticalLayout",
    elements: [
      { type: "Control", scope: "#/properties/name" },
      {
        type: "Control", scope: "#/properties/address",
        options: {
          detail: {
            type: "VerticalLayout",
            elements: [
              { type: "Control", scope: "#/properties/address/properties/city" },
              { type: "Control", scope: "#/properties/address/properties/has_cedex" },
              { type: "Control", scope: "#/properties/address/properties/cedex" },
              { type: "Control", scope: "#/properties/address/properties/unit" },
            ],
          },
        },
      },
    ],
  } as never,
  rjsf: { schema: { type: "object", properties: { name: { type: "string" }, address: { type: "object" } } }, uiSchema: {} },
  version: 1,
}

// jsdom has no layout: give every field a distinct deterministic box, and everything else a form-sized one,
// so EditableForm measures real boxes and renders the row toolbars.
const POS: Record<string, [number, number, number, number]> = {
  name: [0, 0, 200, 40],
  address: [0, 70, 300, 40],
  "address.city": [0, 130, 200, 40],
  "address.has_cedex": [0, 190, 200, 40],
  "address.cedex": [0, 250, 200, 40],
  "address.unit": [0, 310, 200, 40],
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
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const key = this.getAttribute("data-field-key") ?? this.getAttribute("data-field-box")
    const [left, top, width, height] = (key ? POS[key] : undefined) ?? [0, 0, 400, 300]
    return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} } as DOMRect
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const renderWorkbench = () => render(<SidebarProvider><FormWorkbench form="address" client="acme" /></SidebarProvider>)
const openEdit = async () => {
  renderWorkbench()
  await userEvent.click(await screen.findByRole("button", { name: /^edit mode$/i }))
}

describe("FormWorkbench catalogue", () => {
  it("fetches the catalogue once and renders the types table from it", async () => {
    renderWorkbench()
    await screen.findByRole("button", { name: /^edit mode$/i })
    expect(mocks.getTypes).toHaveBeenCalledTimes(1)
    expect(mocks.getFields).toHaveBeenCalledWith("address")
    await userEvent.click(screen.getByRole("tab", { name: "Types" }))
    expect(await screen.findByRole("table", { name: "Type catalogue" })).toBeTruthy()
    expect(screen.getByText("str")).toBeTruthy()
  })

  it("selects a nested catalogue field and saves its dotted overlay key", async () => {
    await openEdit()
    await userEvent.click(await screen.findByRole("tab", { name: "Inspector" }))
    await userEvent.click(await screen.findByRole("button", { name: /^CEDEX/ }))
    await userEvent.type(await screen.findByLabelText("Label"), "CEDEX code")
    await userEvent.tab()
    await waitFor(() => expect(mocks.saveOverlay).toHaveBeenCalledWith("acme", "address", {
      fields: { "address.cedex": { label: "CEDEX code" } },
    }))
  })
})

describe("FormWorkbench merged edit mode", () => {
  const saved = { layout: [{ columns: 2, fields: ["name", "address"] }] }

  it("shows the row toolbars on the form and no separate layout board", async () => {
    mocks.getOverlay.mockResolvedValue(saved)
    await openEdit()
    expect(await screen.findByRole("region", { name: "Row 1" })).toBeTruthy()
    expect(await screen.findByRole("region", { name: "address · 1" })).toBeTruthy()
    expect(screen.queryByLabelText("Form layout")).toBeNull()
    expect(document.querySelectorAll("[data-row]")).toHaveLength(0)
  })

  it("PUTs one layout with dotted nested keys, leaving the top-level row alone", async () => {
    mocks.getOverlay.mockResolvedValue(saved)
    await openEdit()
    const row = await screen.findByRole("region", { name: "address · 1" })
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

  it("saves the new columns when a top-level row chip is clicked", async () => {
    mocks.getOverlay.mockResolvedValue(saved)
    await openEdit()
    const row = await screen.findByRole("region", { name: "Row 1" })
    await userEvent.click(within(row).getByRole("button", { name: "3" }))
    await waitFor(() => expect(mocks.saveOverlay).toHaveBeenCalledTimes(1))
    const body = mocks.saveOverlay.mock.calls[0][2] as { layout: LayoutRow[] }
    expect(body.layout[0]).toEqual({ columns: 3, fields: ["name", "address"] })
    expect(body.layout.slice(1)).toEqual([
      { columns: 1, fields: ["address.city"] },
      { columns: 1, fields: ["address.has_cedex"] },
      { columns: 1, fields: ["address.cedex"] },
      { columns: 1, fields: ["address.unit"] },
    ])
  })

  it("moves a whole top-level group (row plus its nested rows) with the up/down buttons", async () => {
    mocks.getOverlay.mockResolvedValue({ layout: [{ columns: 2, fields: ["name"] }, { columns: 2, fields: ["address"] }] })
    await openEdit()
    const row = await screen.findByRole("region", { name: "Row 2" })
    await userEvent.click(within(row).getByRole("button", { name: "Move row 2 up" }))
    await waitFor(() => expect(mocks.saveOverlay).toHaveBeenCalledTimes(1))
    const body = mocks.saveOverlay.mock.calls[0][2] as { layout: LayoutRow[] }
    expect(body.layout).toEqual([
      { columns: 2, fields: ["address"] },
      { columns: 1, fields: ["address.city"] },
      { columns: 1, fields: ["address.has_cedex"] },
      { columns: 1, fields: ["address.cedex"] },
      { columns: 1, fields: ["address.unit"] },
      { columns: 2, fields: ["name"] },
    ])
  })

  it("changes the columns of only the nested scope", async () => {
    mocks.getOverlay.mockResolvedValue({
      layout: [{ columns: 2, fields: ["name", "address"] }, { columns: 2, fields: ["address.city", "address.cedex"] }],
    })
    await openEdit()
    const row = await screen.findByRole("region", { name: "address · 1" })
    await userEvent.click(within(row).getByRole("button", { name: "3" }))
    await waitFor(() => expect(mocks.saveOverlay).toHaveBeenCalledTimes(1))
    const body = mocks.saveOverlay.mock.calls[0][2] as { layout: LayoutRow[] }
    expect(body.layout).toEqual([
      { columns: 2, fields: ["name", "address"] },
      { columns: 3, fields: ["address.city", "address.cedex"] },
      { columns: 1, fields: ["address.has_cedex"] },
      { columns: 1, fields: ["address.unit"] },
    ])
  })

  it("reorders only the nested scope when a nested row is moved", async () => {
    mocks.getOverlay.mockResolvedValue({
      layout: [{ columns: 2, fields: ["name", "address"] }, { columns: 2, fields: ["address.city", "address.cedex"] }],
    })
    await openEdit()
    const row = await screen.findByRole("region", { name: "address · 1" })
    await userEvent.click(within(row).getByRole("button", { name: "Move address · 1 down" }))
    await waitFor(() => expect(mocks.saveOverlay).toHaveBeenCalledTimes(1))
    const body = mocks.saveOverlay.mock.calls[0][2] as { layout: LayoutRow[] }
    expect(body.layout).toEqual([
      { columns: 2, fields: ["name", "address"] },
      { columns: 1, fields: ["address.has_cedex"] },
      { columns: 2, fields: ["address.city", "address.cedex"] },
      { columns: 1, fields: ["address.unit"] },
    ])
  })

  it("keeps the previous overlay and shows the 422 reasons", async () => {
    mocks.getOverlay.mockResolvedValue(saved)
    mocks.saveOverlay.mockRejectedValueOnce(Object.assign(new Error("422"), {
      status: 422, body: { detail: ["layout[1]: field 'address.city' is already in two rows (row 0)"] },
    }))
    await openEdit()
    await userEvent.click(within(await screen.findByRole("region", { name: "address · 1" })).getByRole("button", { name: "3" }))
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("layout[1]: field 'address.city' is already in two rows")
    await waitFor(() =>
      expect(within(screen.getByRole("region", { name: "address · 1" })).getByRole("button", { name: "1" }).getAttribute("aria-pressed")).toBe("true"))
    expect(mocks.getOverlay).toHaveBeenCalledTimes(1)
  })

  it("keeps values inert in edit mode", async () => {
    mocks.getOverlay.mockResolvedValue(saved)
    await openEdit()
    const content = await screen.findByTestId("editable-content")
    expect(content.hasAttribute("inert")).toBe(true)
    const input = within(content).getByLabelText("Name value") as HTMLInputElement
    act(() => input.focus())
    expect(document.activeElement).not.toBe(input)
    expect(input.value).toBe("")
  })

  it("selects a field through its Edit pill and deselects with Esc", async () => {
    mocks.getOverlay.mockResolvedValue(saved)
    await openEdit()
    await screen.findByRole("region", { name: "Row 1" })
    await userEvent.click(screen.getByRole("button", { name: "Edit address.cedex" }))
    expect(screen.getByRole("tab", { name: "Inspector" }).getAttribute("aria-selected")).toBe("true")
    expect(document.querySelector("p.font-mono.text-sm.font-medium")?.textContent).toBe("address.cedex")

    await userEvent.keyboard("{Escape}")
    expect(document.querySelector("p.font-mono.text-sm.font-medium")).toBeNull()
    expect(screen.getByText(/Select a field in the list/)).toBeTruthy()
  })
})
