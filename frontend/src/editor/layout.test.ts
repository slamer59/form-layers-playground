import { describe, expect, it } from "vitest"
import { addRow, cleanLayout, deleteRow, dropIndex, fitSpans, layoutFromUischema, moveField, moveRow, setRowCols, spanOf, splitOverflow, type LayoutRow } from "./layout"

const keys = ["name", "email", "age", "has_allergies", "allergies", "comment"]
const rows = (): LayoutRow[] => [
  { columns: 2, fields: ["name", "email"] },
  { columns: 3, fields: ["age", "has_allergies", "comment"] },
  { columns: 1, fields: ["allergies"] },
]

describe("cleanLayout", () => {
  it("appends unlisted fields one per row, in schema order", () =>
    expect(cleanLayout([{ columns: 2, fields: ["email", "name"] }], keys)).toEqual([
      { columns: 2, fields: ["email", "name"] },
      ...["age", "has_allergies", "allergies", "comment"].map((k) => ({ columns: 1, fields: [k] })),
    ]))
  it("drops unknown and duplicate keys and clamps columns to 1-4", () =>
    expect(cleanLayout([{ columns: 9, fields: ["ghost", "name", "name"] }, { columns: 0, fields: [] }], ["name"])).toEqual([
      { columns: 4, fields: ["name"] }, { columns: 1, fields: [] },
    ]))
  it("is one field per row without a layout", () => expect(cleanLayout(undefined, ["a", "b"])).toEqual([
    { columns: 1, fields: ["a"] }, { columns: 1, fields: ["b"] },
  ]))
})

describe("moveField", () => {
  it("moves into another row before a position and does not mutate", () => {
    const r = rows(); const out = moveField(r, "name", 1, 1)
    expect(out[1].fields).toEqual(["age", "name", "has_allergies", "comment"])
    expect(r).toEqual(rows())
  })
  it("grows a full row so the field gets its own cell (capped at 4)", () => {
    const out = moveField(rows(), "name", 1, null)
    expect(out[1]).toEqual({ columns: 4, fields: ["age", "has_allergies", "comment", "name"] })
    expect(moveField(out, "email", 1, null)[0].columns).toBe(4)
  })
  it("removes the row it emptied", () => {
    const out = moveField(rows(), "allergies", 0, null)
    expect(out).toHaveLength(2)
    expect(out[0]).toEqual({ columns: 3, fields: ["name", "email", "allergies"] })
  })
  it("makes a new row when the index is past the end", () => {
    const out = moveField(rows(), "email", 99, null)
    expect(out[0].fields).toEqual(["name"])
    expect(out[3]).toEqual({ columns: 1, fields: ["email"] })
  })
  it("reorders inside a row, compensating for its own removal", () => {
    expect(moveField(rows(), "name", 0, 2)[0].fields).toEqual(["email", "name"])
    expect(moveField(rows(), "email", 0, 0)[0].fields).toEqual(["email", "name"])
  })
  it("keeps a hidden field in its cell like any other", () =>
    expect(moveField(rows(), "comment", 0, 0)[0].fields).toEqual(["comment", "name", "email"]))
})

describe("dropIndex", () => {
  it("lands after the target when dragging forward in the same row, before otherwise", () => {
    const r = rows()
    expect(dropIndex(r, "name", "email")).toEqual({ row: 0, index: 2 })
    expect(dropIndex(r, "email", "name")).toEqual({ row: 0, index: 0 })
    expect(dropIndex(r, "name", "age")).toEqual({ row: 1, index: 0 })
  })
})

describe("rows", () => {
  it("setRowCols clamps", () => {
    expect(setRowCols(rows(), 2, 3)[2].columns).toBe(3)
    expect(setRowCols(rows(), 2, 7)[2].columns).toBe(4)
  })
  it("moveRow swaps and ignores out of range", () => {
    expect(moveRow(rows(), 0, 1).map((r) => r.fields[0])).toEqual(["age", "name", "allergies"])
    expect(moveRow(rows(), 0, -1)).toEqual(rows())
  })
  it("deleteRow only removes empty rows; addRow appends an empty 2 column row", () => {
    expect(deleteRow(rows(), 0)).toEqual(rows())
    const added = addRow(rows())
    expect(added[3]).toEqual({ columns: 2, fields: [] })
    expect(deleteRow(added, 3)).toEqual(rows())
  })
})

describe("spanOf", () => {
  it("defaults to 1 and is capped by the row's columns", () => {
    expect(spanOf(undefined, 3)).toBe(1)
    expect(spanOf(2, 3)).toBe(2)
    expect(spanOf(4, 2)).toBe(2)
    expect(spanOf(0, 2)).toBe(1)
  })
})

describe("fitSpans", () => {
  it("caps spans to the row, drops span 1 and empty entries", () => {
    const r: LayoutRow[] = [{ columns: 2, fields: ["a", "b", "c"] }]
    expect(fitSpans(r, { a: { span: 3 }, b: { span: 1, label: "B" }, c: { span: 1 }, z: { span: 9 } })).toEqual({ a: { span: 2 }, b: { label: "B" }, z: { span: 9 } })
  })
})

describe("layoutFromUischema", () => {
  it("reads rows from HorizontalLayouts and bare controls", () =>
    expect(layoutFromUischema({ elements: [
      { type: "HorizontalLayout", options: { columns: 3 }, elements: [{ type: "Control", scope: "#/properties/a" }, { type: "Control", scope: "#/properties/b" }] },
      { type: "Control", scope: "#/properties/c" },
    ] })).toEqual([{ columns: 3, fields: ["a", "b"] }, { columns: 1, fields: ["c"] }]))
})

describe("splitOverflow: a row never holds a second line of fields", () => {
  const spans = (m: Record<string, number>) => (k: string) => m[k]

  it("moves fields that do not fit into a new row of the same width", () => {
    expect(splitOverflow([{ columns: 2, fields: ["a", "b", "c"] }])).toEqual([
      { columns: 2, fields: ["a", "b"] },
      { columns: 2, fields: ["c"] },
    ])
  })
  it("counts spans: a wide field that does not fit starts a new row", () => {
    expect(splitOverflow([{ columns: 3, fields: ["a", "b", "c"] }], spans({ a: 2, b: 2 }))).toEqual([
      { columns: 3, fields: ["a"] },
      { columns: 3, fields: ["b", "c"] },
    ])
  })
  it("leaves rows that fit, and empty rows, untouched", () => {
    const rows = [{ columns: 3, fields: ["a", "b"] }, { columns: 2, fields: [] }]
    expect(splitOverflow(rows)).toEqual(rows)
  })
  it("lowering the column count spills the extras into a following row", () => {
    const rows = setRowCols([{ columns: 3, fields: ["a", "b", "c"] }, { columns: 1, fields: ["d"] }], 0, 1)
    expect(splitOverflow(rows).map((r) => r.fields)).toEqual([["a"], ["b"], ["c"], ["d"]])
  })
})
