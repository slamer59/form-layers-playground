import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { JsonFormsRenderer } from "@/renderers/jsonforms"
import { RjsfRenderer } from "@/renderers/rjsf"
import { TanstackFormRenderer } from "@/renderers/tanstack"
import address from "../../../fixtures/address.acme.json"
import { EditableForm } from "./EditableForm"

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
      const user = userEvent.setup()
      const email = container.querySelector<HTMLElement>('input[id*="email"], input[placeholder="you@company.com"]')!
      await user.click(email)
      expect(onSelect).toHaveBeenLastCalledWith("email")
      await user.click(container.querySelector("form")!)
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
    })
  })
}

describe("hidden fields strip", () => {
  it("lists hidden fields with an Edit button each", async () => {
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
