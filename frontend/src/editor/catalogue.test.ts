import { describe, expect, it } from "vitest"
import type { FieldCapability } from "@/lib/api"
import { catalogueFields, controllersFor, findCatalogueField, mergeEntry } from "./catalogue"

const entry = (over: Partial<FieldCapability>): FieldCapability => ({
  type: "str",
  title: null,
  required: false,
  status: "editable",
  widgets: ["input", "textarea", "password"],
  default_widget: "input",
  overlay: ["label", "help", "hidden", "required", "span", "widget", "placeholder"],
  limits: {},
  choices: null,
  note: "",
  ...over,
})

// Nested catalogue: union branches share `path`, like GET /api/forms/address/fields.
const fields: Record<string, FieldCapability> = {
  name: entry({ title: "Name", required: true }),
  address: entry({ type: "union", title: "Address", required: true, status: "limited", widgets: [], default_widget: "select", overlay: ["label", "help", "hidden"] }),
  "address.FR.country": entry({ title: "Country", required: true, choices: ["FR"], path: "address.country", parent: "address", branch: "FR" }),
  "address.DE.country": entry({ title: "Country", required: true, choices: ["DE"], path: "address.country", parent: "address", branch: "DE" }),
  "address.FR.has_cedex": entry({ type: "bool", title: "Business address (CEDEX)", widgets: ["checkbox", "switch"], default_widget: "checkbox", overlay: ["label", "help", "hidden", "required", "span", "widget"], path: "address.has_cedex", parent: "address", branch: "FR" }),
  "address.FR.cedex": entry({ title: "CEDEX", path: "address.cedex", parent: "address", branch: "FR" }),
  "address.US.apartment": entry({ type: "bool", title: "Apartment or suite", widgets: ["checkbox", "switch"], default_widget: "checkbox", overlay: ["label", "help", "hidden", "required", "span", "widget"], path: "address.apartment", parent: "address", branch: "US" }),
  "address.US.unit": entry({ title: "Unit", path: "address.unit", parent: "address", branch: "US" }),
  "address.JP.building": entry({ type: "bool", title: "Building or apartment block", widgets: ["checkbox", "switch"], default_widget: "checkbox", overlay: ["label", "help", "hidden", "required", "span", "widget"], path: "address.building", parent: "address", branch: "JP" }),
  "address.JP.building_name": entry({ title: "Building name", path: "address.building_name", parent: "address", branch: "JP" }),
}

describe("catalogueFields", () => {
  const items = catalogueFields(fields)

  it("keeps top-level and nested fields, in catalogue order", () => {
    expect(items.map((i) => i.key)).toEqual([
      "name", "address", "address.country", "address.has_cedex", "address.cedex", "address.apartment",
      "address.unit", "address.building", "address.building_name",
    ])
    expect(items[0].depth).toBe(0)
    expect(items[2].depth).toBe(1)
  })

  it("deduplicates union branches sharing a path and remembers their tags", () => {
    const country = findCatalogueField(items, "address.country")!
    expect(country.catalogueKeys).toEqual(["address.FR.country", "address.DE.country"])
    expect(country.branches).toEqual(["FR", "DE"])
    expect(country.entry.path).toBe("address.country")
    expect(items.filter((i) => i.key === "address.country")).toHaveLength(1)
  })

  it("selects a nested field by its overlay-addressable path, not the branch-tagged catalogue key", () => {
    const cedex = findCatalogueField(items, "address.cedex")!
    expect(cedex.key).toBe("address.cedex")
    expect(cedex.entry.path).toBe("address.cedex")
    expect(cedex.branches).toEqual(["FR"])
    // A branch-tagged key coming from the server resolves to the same path.
    expect(findCatalogueField(items, "address.FR.cedex")?.key).toBe("address.cedex")
  })

  it("merges branches conservatively (required in any, strictest limits, shared choices)", () => {
    const merged = mergeEntry([
      entry({ required: true, limits: { minimum: 2, maximum: 40 }, choices: ["a", "b", "c"] }),
      entry({ required: false, limits: { minimum: 5, maximum: 30 }, choices: ["b", "c", "d"] }),
    ])
    expect(merged.required).toBe(true)
    expect(merged.limits).toEqual({ minimum: 5, maximum: 30 })
    expect(merged.choices).toEqual(["b", "c"])
  })

  it("offers only branch-compatible boolean controllers at the same level", () => {
    const cedex = findCatalogueField(items, "address.cedex")!
    expect(controllersFor(items, cedex).map((i) => i.key)).toEqual(["address.has_cedex"])
    const name = findCatalogueField(items, "name")!
    expect(controllersFor(items, name)).toEqual([])
  })
})
