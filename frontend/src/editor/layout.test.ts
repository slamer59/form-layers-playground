import { describe, expect, it } from "vitest"
import type { JsonSchema } from "@/schema-form/types/json-schema"
import { addRow, canonicalLayout, cleanLayout, defaultLayout, deleteRow, dropIndex, fitSpans, layoutFromUischema, moveField, moveGroup, moveRow, setRowCols, spanOf, splitOverflow, splitScopeRows, type LayoutRow } from "./layout"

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

describe("scopes: rows hold fields of one object level", () => {
  const keys = ["name", "email", "address.postal_code", "address.city", "billing_address.zip"]
  const scoped = (): LayoutRow[] => [
    { columns: 2, fields: ["name", "email"] },
    { columns: 2, fields: ["address.postal_code", "address.city"] },
    { columns: 1, fields: ["billing_address.zip"] },
  ]

  it("cleanLayout drops foreign keys from a mixed row, then appends them one per row", () =>
    expect(cleanLayout([{ columns: 2, fields: ["name", "address.city"] }], ["name", "address.city"])).toEqual([
      { columns: 2, fields: ["name"] },
      { columns: 1, fields: ["address.city"] },
    ]))
  it("cleanLayout ignores unknown and duplicate dotted keys", () =>
    expect(cleanLayout([
      { columns: 2, fields: ["address.postal_code", "address.city"] },
      { columns: 2, fields: ["address.city", "ghost", "name"] },
    ], keys.slice(0, 4))).toEqual([
      { columns: 2, fields: ["address.postal_code", "address.city"] },
      { columns: 2, fields: ["name"] },
      { columns: 1, fields: ["email"] },
    ]))
  it("moveField refuses another object's row and accepts an empty one", () => {
    const rows = scoped()
    expect(moveField(rows, "address.city", 0, null)).toEqual(rows)
    expect(moveField(rows, "name", 1, 0)).toEqual(rows)
    const withEmpty = [...rows, { columns: 2, fields: [] }]
    expect(moveField(withEmpty, "address.city", 3, null)[3].fields).toEqual(["address.city"])
  })
  it("dropIndex is null across scopes and after the right field otherwise", () => {
    const rows = scoped()
    expect(dropIndex(rows, "name", "address.city")).toBeNull()
    expect(dropIndex(rows, "address.postal_code", "address.city")).toEqual({ row: 1, index: 2 })
  })
  it("splitOverflow moves a foreign field into its own row", () =>
    expect(splitOverflow([{ columns: 3, fields: ["name", "email", "address.city", "address.zip"] }])).toEqual([
      { columns: 3, fields: ["name", "email"] },
      { columns: 3, fields: ["address.city", "address.zip"] },
    ]))
  it("splitScopeRows reflows only the given scope", () => {
    const rows: LayoutRow[] = [
      { columns: 1, fields: ["name", "email"] },
      { columns: 1, fields: ["address.city", "address.zip"] },
    ]
    expect(splitScopeRows(rows, "address", () => 1)).toEqual([rows[0], { columns: 1, fields: ["address.city"] }, { columns: 1, fields: ["address.zip"] }])
    expect(splitScopeRows(rows, null, () => 1)).toEqual([{ columns: 1, fields: ["name"] }, { columns: 1, fields: ["email"] }, rows[1]])
  })
  it("fitSpans caps dotted keys against their row", () =>
    expect(fitSpans([{ columns: 2, fields: ["address.city", "address.zip"] }], {
      "address.city": { span: 3 }, "address.zip": { span: 1, label: "ZIP" },
    })).toEqual({ "address.city": { span: 2 }, "address.zip": { label: "ZIP" } }))
})

describe("defaultLayout", () => {
  const schema: JsonSchema = {
    properties: {
      name: { type: "string" },
      address: { oneOf: [{ $ref: "#/$defs/Fr" }, { $ref: "#/$defs/Us" }] },
    },
    $defs: {
      Fr: {
        type: "object",
        properties: { country: {}, street: {}, postal_code: {}, city: {} },
        "x-ui": { layout: [{ columns: 2, fields: ["postal_code", "city"] }] },
      },
      Us: {
        type: "object",
        properties: { country: {}, street: {}, city: {}, state: {}, zip: {} },
        "x-ui": { layout: [{ columns: 2, fields: ["city", "state"] }] },
      },
    },
  }
  const children = { address: ["country", "street", "postal_code", "city", "state", "zip"] }
  const uischema = {
    type: "VerticalLayout",
    elements: [
      { type: "Control", scope: "#/properties/name" },
      { type: "Control", scope: "#/properties/address", options: { detail: { type: "VerticalLayout", elements: [
        { type: "Control", scope: "#/properties/address/properties/cedex" },
      ] } } },
    ],
  }

  it("puts a branch's rows under its top-level field, with dotted keys", () =>
    expect(defaultLayout(schema, uischema, children)).toEqual([
      { columns: 1, fields: ["name"] },
      { columns: 1, fields: ["address"] },
      { columns: 2, fields: ["address.postal_code", "address.city"] },
      { columns: 1, fields: ["address.country"] },
      { columns: 1, fields: ["address.street"] },
      { columns: 1, fields: ["address.state"] },
      { columns: 1, fields: ["address.zip"] },
      { columns: 1, fields: ["address.cedex"] },
    ]))
  it("keeps the uischema's horizontal top-level rows", () =>
    expect(defaultLayout(undefined, { elements: [
      { type: "HorizontalLayout", options: { columns: 2 }, elements: [
        { type: "Control", scope: "#/properties/a" },
        { type: "Control", scope: "#/properties/b" },
      ] },
      { type: "Control", scope: "#/properties/c" },
    ] }, {})).toEqual([
      { columns: 2, fields: ["a", "b"] },
      { columns: 1, fields: ["c"] },
    ]))
})

describe("canonicalLayout", () => {
  it("groups a scope's rows directly after the row holding its parent control", () =>
    expect(canonicalLayout([
      { columns: 1, fields: ["name"] },
      { columns: 2, fields: ["address.city"] },
      { columns: 1, fields: ["address"] },
      { columns: 1, fields: ["billing_address"] },
      { columns: 1, fields: ["billing_address.zip"] },
      { columns: 1, fields: ["address.street"] },
    ], { address: {}, billing_address: {} })).toEqual([
      { columns: 1, fields: ["name"] },
      { columns: 1, fields: ["address"] },
      { columns: 2, fields: ["address.city"] },
      { columns: 1, fields: ["address.street"] },
      { columns: 1, fields: ["billing_address"] },
      { columns: 1, fields: ["billing_address.zip"] },
    ]))
  it("keeps empty rows in top-level order", () =>
    expect(canonicalLayout([
      { columns: 1, fields: ["address"] },
      { columns: 2, fields: [] },
      { columns: 1, fields: ["address.city"] },
    ], { address: {} })).toEqual([
      { columns: 1, fields: ["address"] },
      { columns: 1, fields: ["address.city"] },
      { columns: 2, fields: [] },
    ]))
})

describe("moveGroup", () => {
  const sections = { address: {}, billing_address: {} }
  const rows = (): LayoutRow[] => [
    { columns: 1, fields: ["name"] },
    { columns: 1, fields: ["address"] },
    { columns: 2, fields: ["address.city"] },
    { columns: 1, fields: ["address.street"] },
    { columns: 1, fields: ["billing_address"] },
    { columns: 1, fields: ["billing_address.zip"] },
  ]
  const swapped = (): LayoutRow[] => [
    { columns: 1, fields: ["name"] },
    { columns: 1, fields: ["billing_address"] },
    { columns: 1, fields: ["billing_address.zip"] },
    { columns: 1, fields: ["address"] },
    { columns: 2, fields: ["address.city"] },
    { columns: 1, fields: ["address.street"] },
  ]

  it("moves a row and its section past the next top-level group", () =>
    expect(moveGroup(rows(), 1, 1, sections)).toEqual(swapped()))
  it("moves a group up past the previous top-level group", () =>
    expect(moveGroup(rows(), 4, -1, sections)).toEqual(swapped()))
  it("is a no-op at the edges and for a nested row", () => {
    const list = rows()
    expect(moveGroup(list, 0, -1, sections)).toBe(list)
    expect(moveGroup(list, 4, 1, sections)).toBe(list)
    expect(moveGroup(list, 2, 1, sections)).toBe(list)
  })
  it("keeps moveRow for rows inside a section", () => {
    const list = rows()
    expect(moveRow(list, 2, 1).slice(1, 4)).toEqual([
      { columns: 1, fields: ["address"] },
      { columns: 1, fields: ["address.street"] },
      { columns: 2, fields: ["address.city"] },
    ])
  })
  it("keeps a section attached when its parent tile is dropped into another row", () => {
    const dropped = moveField([
      { columns: 1, fields: ["name"] },
      { columns: 1, fields: ["email"] },
      { columns: 1, fields: ["address"] },
      { columns: 2, fields: ["address.city", "address.cedex"] },
    ], "address", 0, null)
    expect(canonicalLayout(dropped, { address: {} })).toEqual([
      { columns: 2, fields: ["name", "address"] },
      { columns: 2, fields: ["address.city", "address.cedex"] },
      { columns: 1, fields: ["email"] },
    ])
  })
})
