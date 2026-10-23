import { describe, expect, it } from "vitest"
import {
  completedCount, deriveStatuses, filterErrors, moveStep, neighbourId, normalizeSteps, splitFields, stepOfField, type Step,
} from "./steps"

const steps: Step[] = [
  { id: "a", title: "Account", fields: ["name", "email"] },
  { id: "b", title: "Health", fields: ["allergies"] },
  { id: "c", title: "Notes", fields: ["comment"] },
  { id: "d", title: "Review", fields: [] },
]

describe("moveStep", () => {
  it("moves a step with arrayMove and leaves the input alone", () => {
    expect(moveStep(steps, "a", "c").map((s) => s.id)).toEqual(["b", "c", "a", "d"])
    expect(moveStep(steps, "d", "a").map((s) => s.id)).toEqual(["d", "a", "b", "c"])
    expect(steps.map((s) => s.id)).toEqual(["a", "b", "c", "d"])
  })
  it("returns the same array for unknown ids or the same id", () => {
    expect(moveStep(steps, "a", "a")).toBe(steps)
    expect(moveStep(steps, "a", "zz")).toBe(steps)
  })
})

describe("neighbourId", () => {
  const withDisabled = steps.map((s) => (s.id === "b" ? { ...s, disabled: true } : s))
  it("goes to the next / previous step", () => {
    expect(neighbourId(steps, "a", 1)).toBe("b")
    expect(neighbourId(steps, "c", -1)).toBe("b")
  })
  it("skips disabled steps", () => {
    expect(neighbourId(withDisabled, "a", 1)).toBe("c")
    expect(neighbourId(withDisabled, "c", -1)).toBe("a")
  })
  it("is null at the ends or when nothing enabled is left", () => {
    expect(neighbourId(steps, "a", -1)).toBeNull()
    expect(neighbourId(steps, "d", 1)).toBeNull()
    expect(neighbourId(steps.map((s, i) => (i ? { ...s, disabled: true } : s)), "a", 1)).toBeNull()
    expect(neighbourId(steps, "nope", 1)).toBeNull()
  })
})

describe("errors per step", () => {
  const errors = [{ path: ["name"], message: "Field required" }, { path: ["comment"], message: "x" }, { path: [], message: "form" }]
  it("finds the step of a field", () => {
    expect(stepOfField(steps, "allergies")?.id).toBe("b")
    expect(stepOfField(steps, "zzz")).toBeUndefined()
  })
  it("keeps only the errors of the given fields", () => {
    expect(filterErrors(errors, steps[0].fields)).toEqual([errors[0]])
    expect(filterErrors(errors, [])).toEqual([])
  })
})

describe("deriveStatuses", () => {
  const errors = [{ path: ["comment"], message: "x" }]
  it("marks pending, current, complete and error", () => {
    const st = deriveStatuses(steps, { activeId: "b", visited: ["a"], errors })
    expect(st).toEqual({ a: "complete", b: "current", c: "error", d: "pending" })
  })
  it("an error wins over current and complete, but only for steps that were visited or hold the error", () => {
    const st = deriveStatuses(steps, { activeId: "c", visited: ["a", "c"], errors })
    expect(st.c).toBe("error")
    expect(st.a).toBe("complete")
  })
  it("counts completed steps", () => {
    expect(completedCount({ a: "complete", b: "current", c: "error", d: "complete" })).toBe(2)
  })
})

describe("splitFields", () => {
  it("spreads fields in order, earlier steps getting the extras", () => {
    expect(splitFields(["a", "b", "c", "d", "e"], 2)).toEqual([["a", "b", "c"], ["d", "e"]])
    expect(splitFields(["a", "b", "c"], 3)).toEqual([["a"], ["b"], ["c"]])
  })
  it("handles more steps than fields and bad counts", () => {
    expect(splitFields(["a"], 3)).toEqual([["a"], [], []])
    expect(splitFields(["a", "b"], 0)).toEqual([["a", "b"]])
  })
})

describe("normalizeSteps", () => {
  it("drops unknown and duplicate fields, appends unlisted fields to the last step", () => {
    const out = normalizeSteps(
      [{ id: "a", title: "A", fields: ["x", "ghost"] }, { id: "b", title: "B", fields: ["x", "y"] }],
      ["x", "y", "z"],
    )
    expect(out.map((s) => s.fields)).toEqual([["x"], ["y", "z"]])
  })
  it("returns one step with everything when there are no steps", () => {
    expect(normalizeSteps([], ["x", "y"])).toEqual([{ id: "all", title: "Form", fields: ["x", "y"] }])
  })
})
