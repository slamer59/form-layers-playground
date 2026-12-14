import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { JsonFormsRenderer } from "@/renderers/jsonforms"
import { RjsfRenderer } from "@/renderers/rjsf"
import { TanstackFormRenderer } from "@/renderers/tanstack"
import address from "../../../fixtures/address.acme.json"
import { EditableForm } from "./EditableForm"
import type { LayoutRow } from "./layout"

type Spec = { schema: { properties: Record<string, unknown> }; uischema: unknown }
const mods = import.meta.glob("../../../fixtures/registration.acme.json", { eager: true, import: "default" }) as Record<string, Spec>
const spec = Object.values(mods)[0]
const RENDERERS = { tanstack: TanstackFormRenderer, rjsf: RjsfRenderer, jsonforms: JsonFormsRenderer } as const

afterEach(cleanup)

// jsdom has no layout: give every element a box so the overlay has something to measure.
const rect = (r: Partial<DOMRect>) => ({ left: 0, top: 0, width: 100, height: 20, right: 100, bottom: 20, x: 0, y: 0, toJSON() {}, ...r }) as DOMRect

for (const [name, Comp] of Object.entries(RENDERERS)) {
  describe(`EditableForm over ${name}`, () => {
    it("selects on click, deselects on background click and Esc, draws a box + Edit pill", async () => {
      const onSelect = vi.fn()
      const { container, rerender } = render(
        <EditableForm schema={spec.schema} uischema={spec.uischema} enabled selected={null} onSelect={onSelect}>
          <Comp schema={spec.schema as never} uischema={spec.uischema as never} value={{}} onChange={() => {}} errors={[]} />
        </EditableForm>,
      )
      await waitFor(() => expect(container.querySelector("label")).toBeTruthy())
      // The renderer subtree is inert to values, so selection happens on the chrome (pills/boxes).
      const email = container.querySelector<HTMLElement>('input[id*="email"], input[placeholder="you@company.com"]')!
      fireEvent.click(email)
      expect(onSelect).toHaveBeenLastCalledWith("email")
      fireEvent.click(container.querySelector("form")!)
      expect(onSelect).toHaveBeenLastCalledWith(null)
      fireEvent.keyDown(window, { key: "Escape" })
      expect(onSelect).toHaveBeenCalledTimes(3)

      // overlay: every located field gets a dashed box; selected is flagged
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() => rect({}))
      rerender(
        <EditableForm schema={spec.schema} uischema={spec.uischema} enabled selected="email" onSelect={onSelect} tags={{ allergies: { dependsOn: "only if has_allergies = true" } }}>
          <Comp schema={spec.schema as never} uischema={spec.uischema as never} value={{}} onChange={() => {}} errors={[]} />
        </EditableForm>,
      )
      await waitFor(() => expect(container.querySelector('[data-field-box="email"][data-selected]')).toBeTruthy())
      expect(container.querySelector('[data-field-box="name"]')).toBeTruthy()
      expect(screen.getByLabelText("Edit email")).toBeTruthy()
      vi.restoreAllMocks()
    })

    it("does nothing when disabled", async () => {
      const onSelect = vi.fn()
      const { container } = render(
        <EditableForm schema={spec.schema} uischema={spec.uischema} enabled={false} selected={null} onSelect={onSelect}>
          <Comp schema={spec.schema as never} uischema={spec.uischema as never} value={{}} onChange={() => {}} errors={[]} />
        </EditableForm>,
      )
      await waitFor(() => expect(container.querySelector("label")).toBeTruthy())
      await userEvent.click(container.querySelector("input")!)
      fireEvent.keyDown(window, { key: "Escape" })
      expect(onSelect).not.toHaveBeenCalled()
      expect(container.querySelector('[data-testid="edit-overlay"]')).toBeNull()
      expect(screen.getByTestId("editable-content").hasAttribute("inert")).toBe(false)
    })
  })
}

describe("hidden fields strip", () => {
  it("lists hidden fields with an Edit button each when no layout places them", async () => {
    const onSelect = vi.fn()
    render(
      <EditableForm schema={spec.schema} uischema={spec.uischema} enabled selected={null} onSelect={onSelect} hiddenFields={[{ key: "comment", label: "Comment" }]}>
        <div />
      </EditableForm>,
    )
    await userEvent.click(screen.getByRole("button", { name: "Edit Comment" }))
    expect(onSelect).toHaveBeenCalledWith("comment")
  })
})

/** Nested Controls of the address fixture's union branches, as boxes/pills would see them. */
const NESTED_CASES = [
  {
    name: "FR delivery CEDEX and billing US unit",
    value: { address: { country: "FR", has_cedex: true }, ship_to_other: true, billing_address: { country: "US", apartment: true } },
    boxes: ["address.cedex", "billing_address.unit"],
    absent: ["address.unit", "address.building_name"],
  },
  {
    name: "US delivery unit",
    value: { address: { country: "US", apartment: true }, ship_to_other: false },
    boxes: ["address.unit"],
    absent: ["address.cedex", "billing_address.unit"],
  },
  {
    name: "JP delivery building_name",
    value: { address: { country: "JP", building: true }, ship_to_other: false },
    boxes: ["address.building_name"],
    absent: ["address.cedex", "billing_address.unit"],
  },
]

for (const [name, Comp] of Object.entries(RENDERERS)) {
  describe(`EditableForm nested fields over ${name}`, () => {
    // jsdom has no layout: give every element a box so the overlay has something to measure.
    const rect = (r: Partial<DOMRect>) => ({ left: 0, top: 0, width: 100, height: 20, right: 100, bottom: 20, x: 0, y: 0, toJSON() {}, ...r }) as DOMRect
    beforeEach(() => { vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() => rect({})) })
    afterEach(() => { vi.restoreAllMocks() })

    const renderEditable = (value: Record<string, unknown>, extra: Partial<React.ComponentProps<typeof EditableForm>> = {}) =>
      render(
        <EditableForm schema={address.schema} uischema={address.uischema} enabled selected={null} onSelect={() => {}} {...extra}>
          <Comp schema={address.schema as never} uischema={address.uischema as never} rjsf={address.rjsf as never} value={value} onChange={() => {}} errors={[]} />
        </EditableForm>,
      )

    for (const c of NESTED_CASES) {
      it(`${c.name}: draws a box for each rendered nested Control, not for hidden ones`, async () => {
        const { container } = renderEditable(c.value)
        await waitFor(() => expect(container.querySelector("label")).toBeTruthy())
        for (const key of c.boxes) {
          await waitFor(() => expect(container.querySelector(`[data-field-box="${key}"]`), key).toBeTruthy())
          expect(screen.getByLabelText(`Edit ${key}`)).toBeTruthy()
        }
        for (const key of c.absent) expect(container.querySelector(`[data-field-box="${key}"]`), key).toBeNull()
      })
    }

    it("selects the dotted overlay key from a nested pill, a nested control and scopes shared labels", async () => {
      const onSelect = vi.fn()
      const value = {
        address: { country: "US", apartment: true, unit: "Apt 4B" },
        ship_to_other: true,
        billing_address: { country: "US", apartment: true, unit: "Suite 5" },
      }
      const { container, rerender } = renderEditable(value, { onSelect })
      await waitFor(() => expect(container.querySelector('[data-field-box="address.unit"]')).toBeTruthy())
      expect(container.querySelector('[data-field-box="billing_address.unit"]')).toBeTruthy()

      // Edit pills target the dotted key directly.
      fireEvent.click(screen.getByLabelText("Edit address.unit"))
      expect(onSelect).toHaveBeenLastCalledWith("address.unit")
      fireEvent.click(screen.getByLabelText("Edit billing_address.unit"))
      expect(onSelect).toHaveBeenLastCalledWith("billing_address.unit")

      // Clicking the control itself follows the (scoped) mapping; both unions render a unit field.
      // (Queried by label element: TanStack's optional-value label points at a tab container, so
      // getByLabelText cannot resolve it, and a bare /^Unit/ would also match the "United States" option.)
      const label = (re: RegExp) => {
        const found = Array.from(container.querySelectorAll("label")).find((l) => re.test((l.textContent ?? "").trim()))
        if (!found) throw new Error(`no label matching ${re}`)
        return found
      }
      fireEvent.click(label(/^Apartment or unit/))
      expect(onSelect).toHaveBeenLastCalledWith("address.unit")
      fireEvent.click(label(/^Unit\b/))
      expect(onSelect).toHaveBeenLastCalledWith("billing_address.unit")

      // Selection is reflected by the box chrome.
      rerender(
        <EditableForm schema={address.schema} uischema={address.uischema} enabled selected="address.unit" onSelect={onSelect}>
          <Comp schema={address.schema as never} uischema={address.uischema as never} rjsf={address.rjsf as never} value={value} onChange={() => {}} errors={[]} />
        </EditableForm>,
      )
      await waitFor(() => expect(container.querySelector('[data-field-box="address.unit"][data-selected]')).toBeTruthy())
    })

    it("shows tags for dotted keys and leaves nested boxes out of the drag layout", async () => {
      const { container } = renderEditable(NESTED_CASES[0].value, {
        tags: { "address.cedex": { hidden: true, dependsOn: "only if has_cedex = true" } },
      })
      await waitFor(() => expect(container.querySelector('[data-field-box="address.cedex"]')).toBeTruthy())
      const box = container.querySelector<HTMLElement>('[data-field-box="address.cedex"]')!
      expect(box.textContent).toContain("hidden")
      expect(box.textContent).toContain("only if has_cedex = true")
      expect(box.getAttribute("draggable")).toBeNull()
      expect(box.querySelector('[draggable="true"]')).toBeNull()
    })
  })
}

// --------------------------------------------------------------------------- //
// Drag editing: fake renderer children with explicit data-field-key hooks.
// --------------------------------------------------------------------------- //

const dragSchema = {
  properties: {
    name: { type: "string" },
    email: { type: "string" },
    address: { type: "object" },
  },
}
const dragUi = {
  type: "VerticalLayout",
  elements: [
    { type: "Control", scope: "#/properties/name" },
    { type: "Control", scope: "#/properties/email" },
    { type: "Control", scope: "#/properties/address" },
    { type: "Control", scope: "#/properties/address/properties/city" },
    { type: "Control", scope: "#/properties/address/properties/zip" },
  ],
}
const dragRows: LayoutRow[] = [
  { columns: 2, fields: ["name", "email"] },
  { columns: 2, fields: ["address"] },
  { columns: 1, fields: ["address.city"] },
  { columns: 1, fields: ["address.zip"] },
]
const dragSections = { address: { label: "Address" } }

const FakeForm = () => (
  <div>
    <div data-field-key="name"><label>Name<input aria-label="Name value" /></label></div>
    <div data-field-key="email"><label>Email<input aria-label="Email value" /></label></div>
    <div data-field-key="address">
      <div data-field-key="address.city"><label>City<input aria-label="City value" /></label></div>
      <div data-field-key="address.zip"><label>Zip<input aria-label="Zip value" /></label></div>
    </div>
  </div>
)

describe("EditableForm drag editing", () => {
  // Deterministic boxes per field key, and a form-sized background box.
  const POS: Record<string, [number, number, number, number]> = {}
  const at = (key: string) => {
    const p = POS[key]
    if (!p) return rect({ width: 400, height: 300, right: 400, bottom: 300 })
    return rect({ left: p[0], top: p[1], width: p[2], height: p[3], right: p[0] + p[2], bottom: p[1] + p[3], x: p[0], y: p[1] })
  }
  beforeEach(() => {
    for (const key of Object.keys(POS)) delete POS[key]
    Object.assign(POS, {
      name: [0, 0, 100, 40],
      email: [120, 0, 100, 40],
      address: [0, 70, 320, 180],
      "address.city": [0, 70, 100, 40],
      "address.zip": [0, 120, 100, 40],
    })
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const key = this.getAttribute("data-field-box") ?? this.getAttribute("data-field-key")
      return at(key ?? "")
    })
  })
  afterEach(() => { vi.restoreAllMocks() })

  const setup = (extra: Partial<React.ComponentProps<typeof EditableForm>> = {}) => {
    const onLayoutChange = vi.fn()
    const onSelect = vi.fn()
    const utils = render(
      <EditableForm
        schema={dragSchema} uischema={dragUi} enabled selected={null} onSelect={onSelect}
        rows={dragRows} sections={dragSections} onLayoutChange={onLayoutChange} {...extra}
      >
        <FakeForm />
      </EditableForm>,
    )
    return { ...utils, onLayoutChange, onSelect }
  }
  const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 20)) })
  const start = async (key: string) => {
    const handle = await screen.findByRole("button", { name: `Move ${key}` })
    act(() => handle.focus())
    fireEvent.keyDown(handle, { code: "Space", key: " " }); await tick()
    return handle
  }
  const arrow = async (handle: HTMLElement, code: "ArrowRight" | "ArrowLeft" | "ArrowUp" | "ArrowDown") => {
    fireEvent.keyDown(document.activeElement ?? handle, { code, key: code }); await tick()
  }
  const drop = async (handle: HTMLElement) => {
    fireEvent.keyDown(document.activeElement ?? handle, { code: "Space", key: " " }); await tick()
  }

  it("moves a top-level field with its grip, dragging a copy of the real field", async () => {
    const p = setup()
    const handle = await start("name")
    // DragOverlay renders a clone of the rendered control, not just its key.
    expect(document.querySelectorAll('input[aria-label="Name value"]')).toHaveLength(2)
    await arrow(handle, "ArrowRight")
    await drop(handle)
    expect(p.onLayoutChange).toHaveBeenCalledTimes(1)
    expect(p.onLayoutChange.mock.calls[0][0]).toEqual([
      { columns: 2, fields: ["email", "name"] },
      { columns: 2, fields: ["address"] },
      { columns: 1, fields: ["address.city"] },
      { columns: 1, fields: ["address.zip"] },
    ])
    expect(document.querySelectorAll('input[aria-label="Name value"]')).toHaveLength(1)
  })

  it("moves a dotted field between its own rows, staying in the address scope", async () => {
    const p = setup()
    const handle = await start("address.city")
    await arrow(handle, "ArrowDown")
    await drop(handle)
    expect(p.onLayoutChange).toHaveBeenCalledTimes(1)
    expect(p.onLayoutChange.mock.calls[0][0]).toEqual([
      { columns: 2, fields: ["name", "email"] },
      { columns: 2, fields: ["address"] },
      { columns: 2, fields: ["address.city", "address.zip"] },
    ])
  })

  it("refuses a drop across object levels", async () => {
    const p = setup()
    const handle = await start("address.city")
    await arrow(handle, "ArrowUp")
    await drop(handle)
    expect(p.onLayoutChange).not.toHaveBeenCalled()
  })

  it("keeps values inert while pills, grips and row controls stay interactive", async () => {
    const p = setup({ tags: { name: { required: true } } })
    const handle = await screen.findByRole("button", { name: "Move name" })
    expect(screen.getByRole("region", { name: "Row 1" })).toBeTruthy()
    expect(screen.getByRole("region", { name: "address · 1" })).toBeTruthy()
    expect(screen.getByTestId("editable-content").hasAttribute("inert")).toBe(true)
    expect(screen.getByTestId("editable-content").contains(handle)).toBe(false)
    expect(screen.getByTestId("editable-content").contains(screen.getByLabelText("Edit name"))).toBe(false)
    expect(screen.getByTestId("editable-content").contains(screen.getByRole("region", { name: "Row 1" }))).toBe(false)

    const input = screen.getByRole("textbox", { name: "Name value" }) as HTMLInputElement
    act(() => input.focus())
    expect(document.activeElement).not.toBe(input)
    const user = userEvent.setup()
    await expect(user.type(input, "secret")).rejects.toThrow()
    expect(input.value).toBe("")

    expect(p.container.querySelector('[data-field-box="name"]')!.textContent).toContain("required")
    await user.click(screen.getByLabelText("Edit name"))
    expect(p.onSelect).toHaveBeenLastCalledWith("name")
    await user.click(screen.getByTestId("edit-background"))
    expect(p.onSelect).toHaveBeenLastCalledWith(null)
  })

  it("shows a hidden field as a ghost box with its Edit pill", async () => {
    const ghostRows: LayoutRow[] = [
      { columns: 2, fields: ["name", "comment"] },
      { columns: 2, fields: ["email"] },
      { columns: 1, fields: ["address.city"] },
      { columns: 1, fields: ["address.zip"] },
    ]
    const p = setup({
      rows: ghostRows, tags: { comment: { hidden: true } }, hiddenFields: [{ key: "comment", label: "Comment" }],
    })
    await waitFor(() => expect(container_ghost()).toBeTruthy())
    const ghost = p.container.querySelector('[data-hidden-placeholder="comment"]')!
    expect(ghost).toBeTruthy()
    expect(ghost.textContent).toContain("hidden")
    // The ghost replaces the strip entry (it is visible in the form).
    expect(screen.queryByTestId("hidden-fields")).toBeNull()
    await userEvent.click(screen.getByLabelText("Edit comment"))
    expect(p.onSelect).toHaveBeenLastCalledWith("comment")
    function container_ghost() { return document.querySelector('[data-hidden-placeholder="comment"]') }
  })

  it("renders no drag chrome when no layout is supplied", async () => {
    render(
      <EditableForm schema={dragSchema} uischema={dragUi} enabled selected={null} onSelect={() => {}}>
        <FakeForm />
      </EditableForm>,
    )
    await waitFor(() => expect(screen.getByLabelText("Edit name")).toBeTruthy())
    expect(screen.queryByRole("button", { name: "Move name" })).toBeNull()
    expect(screen.queryByRole("region", { name: "Row 1" })).toBeNull()
  })
})
