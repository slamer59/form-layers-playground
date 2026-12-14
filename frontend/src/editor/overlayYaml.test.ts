import { describe, expect, it } from "vitest"
import { overlayToYaml } from "./overlayYaml"

describe("overlayToYaml", () => {
  it("writes fields, layout, order and rules in the backend's YAML shape", () => {
    const y = overlayToYaml({
      layout: [{ columns: 2, fields: ["name", "email"] }],
      fields: { email: { required: true, label: "Work email" }, allergies: { choices: ["gluten", "peanuts"] } },
      order: ["name", "email"],
      rules: [{ when: [{ field: "has_allergies", op: "eq", value: true }], show: ["allergies"], require: ["allergies"] }],
    })
    expect(y).toContain("  - {columns: 2, fields: [name, email]}")
    expect(y).toContain("  email: {required: true, label: Work email}")
    expect(y).toContain("  allergies: {choices: [gluten, peanuts]}")
    expect(y).toContain("order: [name, email]")
    expect(y).toContain("  - when: [{field: has_allergies, op: eq, value: true}]")
    expect(y).toContain("    require: [allergies]")
  })
  it("quotes strings that need it and says so when empty", () => {
    expect(overlayToYaml({ fields: { a: { help: "Hello: world" } } })).toContain('help: "Hello: world"')
    expect(overlayToYaml({})).toMatch(/^# no changes/)
  })
})
