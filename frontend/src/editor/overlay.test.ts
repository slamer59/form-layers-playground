import { describe, expect, it } from "vitest"
import { allowedWidgets, checkFieldOverlay, defaultWidget, kindOf, withProp, type JsonProp } from "./overlay"

const age: JsonProp = { type: "integer", minimum: 0, maximum: 120 }
const allergies: JsonProp = { type: "array", items: { enum: ["gluten", "peanuts", "eggs"] } }
const email: JsonProp = { anyOf: [{ type: "string" }, { type: "null" }] }

describe("kinds and widgets", () => {
  it("reads Pydantic's Optional (anyOf null) as the inner type", () => {
    expect(kindOf(email)).toBe("string")
    expect(defaultWidget(email)).toBe("input")
  })
  it("offers only widgets that can render the type", () => {
    expect(allowedWidgets(age)).toEqual(["input", "slider"])
    expect(allowedWidgets(allergies)).toEqual(["checkboxes", "multiselect"])
  })
  it("uses radio up to 4 choices, select beyond", () => {
    expect(defaultWidget({ enum: ["a", "b"] })).toBe("radio")
    expect(defaultWidget({ enum: ["a", "b", "c", "d", "e"] })).toBe("select")
  })
})

describe("tighten-only guard (mirrors check_overlay)", () => {
  it("rejects the same cases as the Python demo", () => {
    expect(checkFieldOverlay(age, true, { max: 200 })).toEqual(["max 200 is looser than code (120)"])
    expect(checkFieldOverlay(age, true, { widget: "switch" })).toEqual(["widget 'switch' can't render integer fields"])
    expect(checkFieldOverlay({ type: "string" }, true, { required: false })).toContain("required in code, can't be made optional")
    expect(checkFieldOverlay({ type: "string" }, true, { hidden: true })).toContain("a required field can't be hidden")
    expect(checkFieldOverlay(allergies, false, { choices: ["chocolate"] })).toEqual(["choices chocolate not allowed by code"])
  })
  it("accepts tightening", () => {
    expect(checkFieldOverlay(age, true, { min: 18, max: 100, widget: "slider" })).toEqual([])
    expect(checkFieldOverlay(allergies, false, { choices: ["gluten"], widget: "multiselect" })).toEqual([])
  })
  it("a required overlay on an optional field can't also be hidden", () => {
    expect(checkFieldOverlay(email, false, { required: true, hidden: true })).toContain("a required field can't be hidden")
  })
})

describe("withProp", () => {
  it("removes empty values so the overlay stays minimal", () => {
    expect(withProp({ label: "A", help: "h" }, "label", "")).toEqual({ help: "h" })
    expect(withProp({}, "min", 18)).toEqual({ min: 18 })
  })
})
