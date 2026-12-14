import { describe, expect, it } from "vitest"
import type { LayoutRow } from "./layout"
import { dropSide, dropTarget, keyboardWhere } from "./realDnd"

const top: LayoutRow[] = [
  { columns: 2, fields: ["name", "email"] },
  { columns: 2, fields: ["age"] },
]

const nested: LayoutRow[] = [
  { columns: 2, fields: ["address", "email"] },
  { columns: 2, fields: ["address.city", "address.zip"] },
  { columns: 2, fields: ["address.state"] },
]
const sections = { address: { label: "Address" } }
const box = (left: number, top: number, width = 100, height = 40) => ({ left, top, width, height })

describe("dropTarget on top-level rows", () => {
  it("moves a field before another one in the same row", () => {
    expect(dropTarget({ rows: top, active: "email", over: "name", where: "before" }))
      .toEqual([{ columns: 2, fields: ["email", "name"] }, top[1]])
  })

  it("moves a field after another one in the same row", () => {
    expect(dropTarget({ rows: top, active: "name", over: "email", where: "after" }))
      .toEqual([{ columns: 2, fields: ["email", "name"] }, top[1]])
  })

  it("moves a field into the slot before a field of another row and grows that row", () => {
    expect(dropTarget({ rows: top, active: "email", over: "age", where: "before" }))
      .toEqual([{ columns: 2, fields: ["name"] }, { columns: 2, fields: ["email", "age"] }])
  })

  it("returns null for a drop that changes nothing", () => {
    expect(dropTarget({ rows: top, active: "name", over: "email", where: "before" })).toBeNull()
  })
})

describe("dropTarget on nested rows", () => {
  it("reorders a dotted field inside its own scope, keeping the canonical section order", () => {
    expect(dropTarget({ rows: nested, active: "address.city", over: "address.zip", where: "after", sections }))
      .toEqual([nested[0], { columns: 2, fields: ["address.zip", "address.city"] }, nested[2]])
  })

  it("refuses a drop from a nested field onto a top-level field", () => {
    expect(dropTarget({ rows: nested, active: "address.city", over: "email", where: "before", sections })).toBeNull()
  })

  it("refuses a drop onto the nested parent control (another level)", () => {
    expect(dropTarget({ rows: nested, active: "address.city", over: "address", where: "after", sections })).toBeNull()
  })

  it("refuses unknown keys", () => {
    expect(dropTarget({ rows: nested, active: "address.city", over: "nope", where: "before", sections })).toBeNull()
    expect(dropTarget({ rows: nested, active: "nope", over: "address.zip", where: "before", sections })).toBeNull()
  })
})

describe("dropTarget on the background", () => {
  it("gives a nested field its own row inside its section", () => {
    const next = dropTarget({ rows: nested, active: "address.city", over: null, where: "row", sections })
    expect(next).toEqual([
      nested[0],
      { columns: 2, fields: ["address.zip"] },
      { columns: 2, fields: ["address.state"] },
      { columns: 1, fields: ["address.city"] },
    ])
    expect(next?.flatMap((r) => r.fields).filter((k) => k.startsWith("address.")).length).toBe(3)
  })

  it("gives a top-level field its own row at the end", () => {
    expect(dropTarget({ rows: top, active: "email", over: null, where: "row" }))
      .toEqual([{ columns: 2, fields: ["name"] }, top[1], { columns: 1, fields: ["email"] }])
  })
})

describe("dropSide", () => {
  it("uses the midpoint of the two measured boxes, within one scope", () => {
    expect(dropSide("name", "email", box(0, 0), box(200, 0))).toBe("before")
    expect(dropSide("name", "email", box(300, 0), box(200, 0))).toBe("after")
  })

  it("falls back to the vertical centre for stacked boxes", () => {
    expect(dropSide("name", "email", box(0, 0), box(0, 100))).toBe("before")
    expect(dropSide("name", "email", box(0, 120), box(0, 100))).toBe("after")
  })

  it("refuses another scope and the same field", () => {
    expect(dropSide("address.city", "email", box(0, 0), box(200, 0))).toBeNull()
    expect(dropSide("name", "name", box(0, 0), box(0, 0))).toBeNull()
  })
})

describe("keyboardWhere", () => {
  it("moves forward targets after, backward targets into the slot before", () => {
    expect(keyboardWhere(top, "name", "email")).toBe("after")
    expect(keyboardWhere(top, "email", "name")).toBe("before")
    expect(keyboardWhere(top, "age", "name")).toBe("before")
  })

  it("returns null across scopes", () => {
    expect(keyboardWhere(nested, "address.city", "email")).toBeNull()
    expect(keyboardWhere(nested, "address.city", "nope")).toBeNull()
  })
})
