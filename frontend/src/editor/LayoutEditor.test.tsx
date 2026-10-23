import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LayoutEditor, badgesFor, type LayoutEditorProps } from "./LayoutEditor"
import type { LayoutRow } from "./layout"

const rows: LayoutRow[] = [
  { columns: 2, fields: ["name", "email"] },
  { columns: 3, fields: ["age"] },
  { columns: 1, fields: [] },
]

// jsdom has no layout: place each cell on a grid by its DOM order so dnd-kit can measure.
beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    // the drag overlay clone sits outside any row: measure the tile it stands for
    const twin = !this.closest?.("[data-row]") && this.textContent && document.querySelector(`[data-field="${this.textContent}"]`)
    if (twin && twin !== this) return twin.getBoundingClientRect()
    const cell = this.closest?.("[data-field],[data-slot]")
    const all = [...document.querySelectorAll("[data-field],[data-slot]")]
    const sec = this.closest?.("[data-row]")
    const r = sec ? Number(sec.getAttribute("data-row")) : 9
    const i = cell ? all.filter((n) => n.closest("[data-row]") === sec).indexOf(cell) : 0
    const x = cell ? i * 120 : 0, y = r * 100 + (cell ? 40 : 0)
    return { x, y, top: y, left: x, bottom: y + 36, right: x + 100, width: 100, height: 36, toJSON: () => ({}) } as DOMRect
  })
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const setup = (extra: Partial<LayoutEditorProps> = {}) => {
  const p = { onSelect: vi.fn(), onChange: vi.fn(), onSpan: vi.fn() }
  render(<LayoutEditor rows={rows} selected={null} {...p} {...extra} />)
  return p
}
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 20)) })

describe("badgesFor", () => {
  it("derives hidden, required, depends-on and overridden; span alone is not an override", () => {
    const meta = {
      fields: { comment: { hidden: true }, email: { label: "Work" }, age: { span: 2 } }, required: ["email"],
      rules: [{ when: [{ field: "has_allergies" }], show: ["allergies"], require: [] }],
    }
    expect(badgesFor("comment", meta)).toEqual(["hidden", "overridden"])
    expect(badgesFor("email", meta)).toEqual(["required", "overridden"])
    expect(badgesFor("allergies", meta)).toEqual(["depends on has_allergies"])
    expect(badgesFor("age", meta)).toEqual([])
  })
})

describe("LayoutEditor", () => {
  it("selects a field on click without reordering", async () => {
    const p = setup()
    await userEvent.click(screen.getByText("age"))
    expect(p.onSelect).toHaveBeenCalledWith("age")
    expect(p.onChange).not.toHaveBeenCalled()
  })

  it("shows rows, empty cells and dimmed hidden fields", () => {
    setup({ fields: { email: { hidden: true } } })
    expect(screen.getAllByText("Empty cell")).toHaveLength(2 + 1) // row 2 has 2 free cells, row 3 one
    expect(screen.getByText("hidden")).toBeTruthy()
    expect(screen.getByText("email")).toBeTruthy()
  })

  it("row controls: columns, remove empty row, add row", async () => {
    const p = setup()
    await userEvent.click(screen.getAllByRole("button", { name: "3" })[0])
    expect(p.onChange).toHaveBeenLastCalledWith([{ columns: 3, fields: ["name", "email"] }, rows[1], rows[2]])
    await userEvent.click(screen.getByRole("button", { name: "Remove row" }))
    expect(p.onChange).toHaveBeenLastCalledWith([rows[0], rows[1]])
    await userEvent.click(screen.getByText(/Add a row/))
    expect(p.onChange).toHaveBeenLastCalledWith([...rows, { columns: 2, fields: [] }])
    await userEvent.click(screen.getByRole("button", { name: "Move row 1 down" }))
    expect(p.onChange).toHaveBeenLastCalledWith([rows[1], rows[0], rows[2]])
  })

  it("width control appears on the selected field and reports the span", async () => {
    const p = setup({ selected: "age" })
    await userEvent.click(screen.getByRole("group", { name: "Width of age" }).querySelectorAll("button")[2])
    expect(p.onSpan).toHaveBeenCalledWith("age", 3)
  })

  it("moves a field with the keyboard to the next cell", async () => {
    const p = setup()
    const handle = screen.getByRole("button", { name: "Move name" })
    act(() => handle.focus())
    fireEvent.keyDown(handle, { code: "Space", key: " " }); await tick()
    fireEvent.keyDown(document.activeElement ?? handle, { code: "ArrowRight", key: "ArrowRight" }); await tick()
    fireEvent.keyDown(document.activeElement ?? handle, { code: "Space", key: " " }); await tick()
    expect(p.onChange).toHaveBeenCalledWith([{ columns: 2, fields: ["email", "name"] }, rows[1], rows[2]])
  })

  it("moves a field to an empty row with the keyboard (down arrow)", async () => {
    const p = setup()
    const handle = screen.getByRole("button", { name: "Move age" })
    act(() => handle.focus())
    fireEvent.keyDown(handle, { code: "Space", key: " " }); await tick()
    fireEvent.keyDown(document.activeElement ?? handle, { code: "ArrowDown", key: "ArrowDown" }); await tick()
    fireEvent.keyDown(document.activeElement ?? handle, { code: "Space", key: " " }); await tick()
    expect(p.onChange).toHaveBeenCalledTimes(1)
    expect(p.onChange.mock.calls[0][0].flatMap((r: LayoutRow) => r.fields)).toEqual(["name", "email", "age"])
    expect(p.onChange.mock.calls[0][0].find((r: LayoutRow) => r.fields.includes("age"))).toBeTruthy()
  })
})

describe("LayoutEditor with nested rows", () => {
  const nested: LayoutRow[] = [
    { columns: 2, fields: ["address.postal_code", "address.city"] },
    { columns: 2, fields: ["address.state", "address.zip"] },
  ]
  const mixed: LayoutRow[] = [
    { columns: 2, fields: ["name", "email"] },
    { columns: 2, fields: ["address.postal_code", "address.city"] },
  ]

  it("selects a nested tile by its dotted key", async () => {
    const p = setup({ rows: nested })
    await userEvent.click(screen.getByText("address.city"))
    expect(p.onSelect).toHaveBeenCalledWith("address.city")
  })

  it("moves a nested tile between its own rows, keeping dotted keys", async () => {
    const p = setup({ rows: nested })
    const handle = screen.getByRole("button", { name: "Move address.city" })
    act(() => handle.focus())
    fireEvent.keyDown(handle, { code: "Space", key: " " }); await tick()
    fireEvent.keyDown(document.activeElement ?? handle, { code: "ArrowDown", key: "ArrowDown" }); await tick()
    fireEvent.keyDown(document.activeElement ?? handle, { code: "Space", key: " " }); await tick()
    expect(p.onChange).toHaveBeenCalledTimes(1)
    const rows = p.onChange.mock.calls[0][0] as LayoutRow[]
    expect(rows.every((r) => r.fields.every((k) => k.startsWith("address.")))).toBe(true)
    expect(rows[1].fields).toContain("address.city")
    expect(rows.flatMap((r) => r.fields).sort()).toEqual(["address.city", "address.postal_code", "address.state", "address.zip"])
  })

  it("refuses a drag from a nested row onto a top-level row", async () => {
    const p = setup({ rows: mixed })
    const handle = screen.getByRole("button", { name: "Move address.city" })
    act(() => handle.focus())
    fireEvent.keyDown(handle, { code: "Space", key: " " }); await tick()
    fireEvent.keyDown(document.activeElement ?? handle, { code: "ArrowUp", key: "ArrowUp" }); await tick()
    fireEvent.keyDown(document.activeElement ?? handle, { code: "Space", key: " " }); await tick()
    expect(p.onChange).not.toHaveBeenCalled()
  })

  it("reports the span of a selected nested tile with its dotted key", async () => {
    const p = setup({ rows: nested, selected: "address.city" })
    await userEvent.click(screen.getByRole("group", { name: "Width of address.city" }).querySelectorAll("button")[1])
    expect(p.onSpan).toHaveBeenCalledWith("address.city", 2)
  })
})

describe("LayoutEditor nested sections", () => {
  const sections = { address: { label: "Address" }, billing_address: { label: "Billing address" } }
  const sectioned: LayoutRow[] = [
    { columns: 2, fields: ["name", "address"] },
    { columns: 2, fields: ["address.postal_code", "address.city"] },
    { columns: 1, fields: ["billing_address"] },
  ]

  it("renders a scope under its parent row with leaf names and dotted selection", async () => {
    const p = setup({ rows: sectioned, sections })
    const address = screen.getByRole("group", { name: "Address" })
    expect(within(address).getByText("postal_code")).toBeTruthy()
    expect(within(address).getByText("city")).toBeTruthy()
    expect(screen.queryByText("address.postal_code")).toBeNull()
    await userEvent.click(within(address).getByText("city"))
    expect(p.onSelect).toHaveBeenCalledWith("address.city")
  })

  it("offers a dashed drop zone for a scope without rows", () => {
    setup({ rows: sectioned, sections })
    expect(screen.getByText("Drop a billing_address field here")).toBeTruthy()
  })
})

describe("LayoutEditor group reorder and numbering", () => {
  const sections = { address: { label: "Address" }, billing_address: { label: "Billing address" } }
  const rows: LayoutRow[] = [
    { columns: 2, fields: ["name", "address"] },
    { columns: 2, fields: ["address.postal_code", "address.city"] },
    { columns: 1, fields: ["address.street"] },
    { columns: 1, fields: ["billing_address"] },
  ]

  it("numbers top-level rows and section rows separately", () => {
    setup({ rows, sections })
    expect(screen.getByRole("region", { name: "Row 1" })).toBeTruthy()
    expect(screen.getByRole("region", { name: "Row 2" })).toBeTruthy()
    expect(screen.getByRole("region", { name: "address · 1" })).toBeTruthy()
    expect(screen.getByRole("region", { name: "address · 2" })).toBeTruthy()
    expect(screen.queryByRole("region", { name: "Row 3" })).toBeNull()
  })

  it("disables the move arrows at each scope's own edges", () => {
    setup({ rows, sections })
    expect(screen.getByRole("button", { name: "Move row 1 up" }).hasAttribute("disabled")).toBe(true)
    expect(screen.getByRole("button", { name: "Move row 2 down" }).hasAttribute("disabled")).toBe(true)
    expect(screen.getByRole("button", { name: "Move address · 1 up" }).hasAttribute("disabled")).toBe(true)
    expect(screen.getByRole("button", { name: "Move address · 2 down" }).hasAttribute("disabled")).toBe(true)
  })

  it("moves a top-level row as a group with its section", async () => {
    const p = setup({ rows, sections })
    await userEvent.click(screen.getByRole("button", { name: "Move row 1 down" }))
    expect(p.onChange).toHaveBeenLastCalledWith([
      { columns: 1, fields: ["billing_address"] },
      { columns: 2, fields: ["name", "address"] },
      { columns: 2, fields: ["address.postal_code", "address.city"] },
      { columns: 1, fields: ["address.street"] },
    ])
  })

  it("moves a nested row only within its own section", async () => {
    const p = setup({ rows, sections })
    await userEvent.click(screen.getByRole("button", { name: "Move address · 1 down" }))
    expect(p.onChange).toHaveBeenLastCalledWith([
      rows[0],
      { columns: 1, fields: ["address.street"] },
      { columns: 2, fields: ["address.postal_code", "address.city"] },
      rows[3],
    ])
  })
})
