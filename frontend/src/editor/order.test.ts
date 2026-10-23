import { describe, expect, it } from "vitest"
import { effectiveOrder, moveField, sameOrder } from "./order"

const keys = ["name", "email", "age", "comment"]

describe("effectiveOrder", () => {
  it("falls back to schema order", () => expect(effectiveOrder(keys, undefined)).toEqual(keys))
  it("puts listed fields first and absent ones after, in schema order", () =>
    expect(effectiveOrder(keys, ["age", "name"])).toEqual(["age", "name", "email", "comment"]))
  it("drops unknown and duplicate keys", () =>
    expect(effectiveOrder(keys, ["ghost", "age", "age", "name"])).toEqual(["age", "name", "email", "comment"]))
})

describe("moveField", () => {
  it("moves down and up", () => {
    expect(moveField(keys, "name", "age")).toEqual(["email", "age", "name", "comment"])
    expect(moveField(keys, "comment", "name")).toEqual(["comment", "name", "email", "age"])
  })
  it("moves hidden fields like any other", () => expect(moveField(keys, "comment", "email")).toEqual(["name", "comment", "email", "age"]))
  it("ignores unknown ids and no-ops", () => {
    expect(moveField(keys, "ghost", "name")).toBe(keys)
    expect(moveField(keys, "name", "name")).toBe(keys)
  })
})

describe("sameOrder", () => {
  it("compares element-wise", () => {
    expect(sameOrder(["a", "b"], ["a", "b"])).toBe(true)
    expect(sameOrder(["a", "b"], ["b", "a"])).toBe(false)
  })
})
