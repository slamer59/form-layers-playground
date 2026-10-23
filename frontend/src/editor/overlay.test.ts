import { describe, expect, it } from "vitest"
import type { FieldCapability } from "@/lib/api"
import { allowedWidgets, checkFieldOverlay, defaultWidget, kindOf, withProp, type JsonProp } from "./overlay"

// A fake catalogue entry shaped like GET /api/forms/{form}/fields (no network in these tests).
const capability = (over: Partial<FieldCapability> = {}): FieldCapability => ({
  type: "str",
  title: null,
  required: false,
  status: "editable",
  widgets: ["input"],
  default_widget: "input",
  overlay: ["label", "help", "hidden", "required", "span", "widget"],
  limits: {},
  choices: null,
  note: "",
  ...over,
})

const age = capability({
  type: "int", required: true, widgets: ["input", "slider"],
  limits: { minimum: 0, maximum: 120 }, overlay: ["label", "help", "hidden", "required", "span", "widget", "min", "max"],
})
const allergies = capability({
  type: "list_literal", widgets: ["checkboxes", "multiselect"], default_widget: "checkboxes",
  choices: ["gluten", "peanuts", "eggs"], overlay: ["label", "help", "hidden", "required", "span", "widget", "choices"],
})
const email = capability({ required: true, widgets: ["input", "textarea", "password"], overlay: ["label", "help", "hidden", "required", "span", "widget", "placeholder"] })
const union = capability({
  type: "union", status: "limited", widgets: [], default_widget: "select", overlay: ["label", "help", "hidden"],
  note: "passes through; the UI offers a branch selector",
})

describe("kinds", () => {
  it("reads Pydantic's Optional (anyOf null) as the inner type", () => {
    const prop: JsonProp = { anyOf: [{ type: "string" }, { type: "null" }] }
    expect(kindOf(prop)).toBe("string")
  })
})

describe("catalogue widgets", () => {
  it("offers exactly the server's widgets, in server order", () => {
    expect(allowedWidgets(age)).toEqual(["input", "slider"])
    expect(allowedWidgets(allergies)).toEqual(["checkboxes", "multiselect"])
    expect(allowedWidgets(union)).toEqual([])
  })
  it("uses the server's default widget, including radio vs select per literal size", () => {
    expect(defaultWidget(age)).toBe("input")
    expect(defaultWidget(capability({ widgets: ["radio", "select", "combobox"], default_widget: "radio" }))).toBe("radio")
    expect(defaultWidget(capability({ widgets: ["radio", "select", "combobox"], default_widget: "select" }))).toBe("select")
    expect(defaultWidget(union)).toBe("select")
  })
})

describe("tighten-only guard (over the catalogue)", () => {
  it("rejects the same cases as the Python demo", () => {
    expect(checkFieldOverlay(age, { max: 200 })).toEqual(["max 200 is looser than code (120)"])
    expect(checkFieldOverlay(age, { widget: "switch" })).toEqual(["widget 'switch' can't render int fields"])
    expect(checkFieldOverlay(email, { required: false })).toContain("required in code, can't be made optional")
    expect(checkFieldOverlay(email, { hidden: true })).toContain("a required field can't be hidden")
    expect(checkFieldOverlay(allergies, { choices: ["chocolate"] })).toEqual(["choices chocolate not allowed by code"])
  })
  it("accepts tightening", () => {
    expect(checkFieldOverlay(age, { min: 18, max: 100, widget: "slider" })).toEqual([])
    expect(checkFieldOverlay(allergies, { choices: ["gluten"], widget: "multiselect" })).toEqual([])
  })
  it("a required overlay on an optional field can't also be hidden", () => {
    expect(checkFieldOverlay(email, { required: true, hidden: true })).toContain("a required field can't be hidden")
  })
  it("leaves limited types label/help/hidden-only", () => {
    expect(checkFieldOverlay(union, { label: "Delivery address", hidden: true })).toEqual([])
    expect(checkFieldOverlay(union, { widget: "select" })).toEqual(["widget 'select' can't render union fields"])
  })
  it("checks a nested catalogue entry with a dotted path", () => {
    const cedex = capability({
      type: "str", widgets: ["input", "textarea", "password"],
      overlay: ["label", "help", "hidden", "required", "span", "widget", "placeholder"],
      path: "address.cedex", parent: "address", branch: "FR",
    })
    expect(checkFieldOverlay(cedex, { label: "CEDEX code" })).toEqual([])
    expect(checkFieldOverlay(cedex, { widget: "slider" })).toEqual(["widget 'slider' can't render str fields"])
  })
})

describe("withProp", () => {
  it("removes empty values so the overlay stays minimal", () => {
    expect(withProp({ label: "A", help: "h" }, "label", "")).toEqual({ help: "h" })
    expect(withProp({}, "min", 18)).toEqual({ min: 18 })
  })
})
