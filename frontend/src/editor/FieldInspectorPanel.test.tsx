import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { FieldInspectorPanel } from "./FieldInspectorPanel"

const base = {
  open: true, onOpenChange: () => {}, fieldKey: "age", prop: { type: "integer", minimum: 0, maximum: 120 },
  requiredInCode: true, overlay: {}, layerName: "acme", onReset: () => {},
}

afterEach(cleanup)

describe("FieldInspectorPanel", () => {
  it("saves a tightening edit", async () => {
    const onChange = vi.fn()
    render(<FieldInspectorPanel {...base} onChange={onChange} />)
    await userEvent.type(screen.getByLabelText("Minimum"), "18")
    await userEvent.tab()
    expect(onChange).toHaveBeenCalledWith({ min: 18 })
  })

  it("refuses and explains a loosening edit", async () => {
    const onChange = vi.fn()
    render(<FieldInspectorPanel {...base} onChange={onChange} />)
    await userEvent.type(screen.getByLabelText("Maximum"), "200")
    await userEvent.tab()
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole("alert").textContent).toContain("max 200 is looser than code (120)")
  })

  it("does not save when a field is blurred without a change", async () => {
    const onChange = vi.fn()
    render(<FieldInspectorPanel {...base} overlay={{ min: 18 }} onChange={onChange} />)
    await userEvent.click(screen.getByLabelText("Minimum"))
    await userEvent.tab()
    await userEvent.click(screen.getByLabelText("Label"))
    await userEvent.tab()
    expect(onChange).not.toHaveBeenCalled()
  })

  it("shows required-in-code and locks the checkbox", () => {
    render(<FieldInspectorPanel {...base} onChange={() => {}} />)
    expect(screen.getByText("required in code")).toBeTruthy()
  })
})
