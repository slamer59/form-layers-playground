import { describe, expect, it } from "vitest"
import type { Spec } from "@/lib/api"
import { pickField, pickFields } from "./pickField"

const control = (k: string, extra = {}) => ({ type: "Control", scope: `#/properties/${k}`, ...extra })
const rule = { effect: "SHOW", condition: { scope: "#", schema: { properties: { has_allergies: { const: true } }, required: ["has_allergies"] } } }
const spec = {
  version: 1,
  schema: {
    type: "object", title: "T",
    properties: { name: { type: "string" }, email: { type: "string" }, has_allergies: { type: "boolean" }, allergies: { type: "array" }, comment: { type: "string" } },
    required: ["name", "has_allergies"],
    allOf: [{ if: {}, then: {} }],
  },
  uischema: {
    type: "VerticalLayout",
    elements: [
      { type: "HorizontalLayout", options: { columns: 2, spans: [1, 1] }, elements: [control("name"), control("email")] },
      { type: "HorizontalLayout", options: { columns: 3, spans: [2, 1] }, elements: [control("has_allergies"), control("comment")] },
      control("allergies", { rule }),
    ],
  },
  rjsf: {
    schema: { type: "object", properties: { name: {}, email: {}, has_allergies: {}, allergies: {}, comment: {} }, required: ["name"] },
    uiSchema: {
      email: { "ui:title": "E" }, "ui:order": ["name", "email", "has_allergies", "allergies", "comment", "*"],
      "ui:layout": [{ columns: 2, fields: ["name", "email"], spans: [1, 1] }, { columns: 3, fields: ["has_allergies", "comment"], spans: [2, 1] }, { columns: 1, fields: ["allergies"], spans: [1] }],
    },
  },
} as unknown as Spec

describe("pickFields", () => {
  const out = pickFields(spec, ["name", "allergies"])
  it("keeps only the given properties and their required, in spec order", () => {
    expect(Object.keys(out.schema.properties)).toEqual(["name", "allergies"])
    expect(out.schema.required).toEqual(["name"])
    expect(Object.keys((out.rjsf.schema as { properties: object }).properties)).toEqual(["name", "allergies"])
  })
  it("filters nested layouts, spans stay aligned and empty rows disappear", () => {
    const el = (out.uischema as unknown as { elements: { type: string; options?: { spans: number[] }; elements?: unknown[]; scope?: string }[] }).elements
    expect(el).toHaveLength(2)
    expect(el[0].elements).toHaveLength(1)
    expect(el[0].options?.spans).toEqual([1])
    expect(el[1].scope).toBe("#/properties/allergies")
  })
  it("keeps the SHOW rule even though its controller lives in another step", () => {
    const el = (out.uischema as unknown as { elements: { rule?: unknown }[] }).elements
    expect(el[1].rule).toEqual(rule)
  })
  it("filters the rjsf order and layout rows", () => {
    const ui = out.rjsf.uiSchema as { "ui:order": string[]; "ui:layout": { fields: string[]; spans: number[] }[] }
    expect(ui["ui:order"]).toEqual(["name", "allergies", "*"])
    expect(ui["ui:layout"].map((r) => r.fields)).toEqual([["name"], ["allergies"]])
    expect(ui["ui:layout"][0].spans).toEqual([1])
  })
  it("does not mutate the spec and reorders nothing when keys are given in another order", () => {
    expect(Object.keys(spec.schema.properties)).toHaveLength(5)
    expect(Object.keys(pickFields(spec, ["comment", "name"]).schema.properties)).toEqual(["name", "comment"])
  })
  it("ignores unknown keys", () => {
    expect(Object.keys(pickFields(spec, ["name", "ghost"]).schema.properties)).toEqual(["name"])
  })
})

describe("pickField (single field, unchanged)", () => {
  it("still reduces to one property", () => {
    const one = pickField(spec, "name")
    expect(Object.keys(one.schema.properties)).toEqual(["name"])
    expect(one.schema.required).toEqual(["name"])
  })
})
