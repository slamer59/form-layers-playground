import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { JsonFormsRenderer } from "@/renderers/jsonforms"
import { RjsfRenderer } from "@/renderers/rjsf"
import { TanstackFormRenderer } from "@/renderers/tanstack"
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
