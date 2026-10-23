import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { FieldOutline, badgesFor } from "./FieldOutline"

const order = ["name", "email", "age", "comment"]
const rowIndex = (el: Element) => order.indexOf(el.closest("li")!.getAttribute("data-field")!)

// jsdom has no layout: stack the rows 40px apart so dnd-kit can compute positions.
beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const li = this.closest?.("li[data-field]")
    const i = li ? rowIndex(li) : 0
    return { x: 0, y: i * 40, top: i * 40, bottom: i * 40 + 36, left: 0, right: 200, width: 200, height: 36, toJSON: () => ({}) } as DOMRect
  })
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe("badgesFor", () => {
  it("derives hidden, required, depends-on and overridden", () => {
    const meta = {
      fields: { comment: { hidden: true }, email: { label: "Work" } }, required: ["email"],
      rules: [{ when: [{ field: "has_allergies" }], show: ["allergies"], require: [] }],
    }
    expect(badgesFor("comment", meta)).toEqual(["hidden", "overridden"])
    expect(badgesFor("email", meta)).toEqual(["required", "overridden"])
    expect(badgesFor("allergies", meta)).toEqual(["depends on has_allergies"])
    expect(badgesFor("name", meta)).toEqual([])
  })
})

describe("FieldOutline", () => {
  it("selects a field on click", async () => {
    const onSelect = vi.fn(); const onReorder = vi.fn()
    render(<FieldOutline order={order} selected={null} onSelect={onSelect} onReorder={onReorder} />)
    await userEvent.click(screen.getByText("age"))
    expect(onSelect).toHaveBeenCalledWith("age")
    expect(onReorder).not.toHaveBeenCalled()
  })

  it("keeps hidden fields in the outline with a badge", () => {
    render(<FieldOutline order={order} fields={{ comment: { hidden: true } }} selected={null} onSelect={() => {}} onReorder={() => {}} />)
    expect(screen.getByText("comment")).toBeTruthy()
    expect(screen.getByText("hidden")).toBeTruthy()
  })

  it("reorders with the keyboard", async () => {
    const onReorder = vi.fn()
    render(<FieldOutline order={order} selected={null} onSelect={() => {}} onReorder={onReorder} />)
    const handle = screen.getByRole("button", { name: "Reorder name" })
    act(() => handle.focus())
    fireEvent.keyDown(handle, { code: "Space", key: " " })
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    fireEvent.keyDown(document.activeElement ?? handle, { code: "ArrowDown", key: "ArrowDown" })
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    fireEvent.keyDown(document.activeElement ?? handle, { code: "Space", key: " " })
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    expect(onReorder).toHaveBeenCalledWith(["email", "name", "age", "comment"])
  })
})
