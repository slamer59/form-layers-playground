import { cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { JsonFormsRenderer } from "@/renderers/jsonforms"
import { RjsfRenderer } from "@/renderers/rjsf"
import { TanstackFormRenderer } from "@/renderers/tanstack"
import { buildIndex, keyFromId, keyOfNode, keyOfTarget, locateFields } from "./mapField"

type Spec = { schema: { properties: Record<string, unknown> }; uischema: unknown }
const mods = import.meta.glob("../../../fixtures/registration.*.json", { eager: true, import: "default" }) as Record<string, Spec>
const spec = (c: string) => Object.entries(mods).find(([k]) => k.includes(`registration.${c}.`))![1]
const RENDERERS = { tanstack: TanstackFormRenderer, rjsf: RjsfRenderer, jsonforms: JsonFormsRenderer } as const

afterEach(cleanup)

describe("keyFromId", () => {
  const keys = ["has", "has_allergies", "name"]
  it("RJSF ids, longest key wins", () => {
    expect(keyFromId("root_has_allergies", keys)).toBe("has_allergies")
    expect(keyFromId("root_name__error", keys)).toBe("name")
    expect(keyFromId("root_names", keys)).toBeNull()
    expect(keyFromId("root__title", keys)).toBeNull()
  })
  it("JSON Forms ids", () => {
    expect(keyFromId("#/properties/name", keys)).toBe("name")
    expect(keyFromId("#/properties/has_allergies-label", keys)).toBe("has_allergies")
    expect(keyFromId("#/properties/nameless", keys)).toBeNull()
  })
})

describe("buildIndex", () => {
  it("indexes titles and uischema labels, drops ambiguous ones", () => {
    const idx = buildIndex({ properties: { a: { title: "Same" }, b: { title: "Same" }, c: { title: "C" } } }, {
      type: "VerticalLayout", elements: [{ type: "Control", scope: "#/properties/c", label: "Work C" }],
    })
    expect(idx.labels.get("same")).toBeUndefined()
    expect(idx.labels.get("c")).toBe("c")
    expect(idx.labels.get("work c")).toBe("c")
  })
  it("matches label text with stars", () => {
    const idx = buildIndex({ properties: { name: { title: "Name" } } })
    const l = document.createElement("label"); l.textContent = "Name *"
    expect(keyOfNode(l, idx)).toBe("name")
  })
})

for (const [rname, Comp] of Object.entries(RENDERERS)) {
  describe(`${rname} DOM mapping (registration fixtures)`, () => {
    for (const client of ["acme", "globex"]) {
      it(`${client}: every rendered top-level field has its own wrapper and maps back`, async () => {
        const s = spec(client)
        const idx = buildIndex(s.schema, s.uischema)
        const { container } = render(
          <Comp schema={s.schema as never} uischema={s.uischema as never} value={{ has_allergies: true }} onChange={() => {}} errors={[]} />,
        )
        await waitFor(() => expect(container.querySelector("label")).toBeTruthy())
        const fields = locateFields(container, idx)
        const expected = ["name", "email", "age", "has_allergies", "allergies"]
        for (const k of expected) expect(fields.has(k), `${rname}/${client}: ${k} located`).toBe(true)
        // wrappers are disjoint (no field wrapper contains another's wrapper)
        for (const [a, wa] of fields) for (const [b, wb] of fields) if (a !== b) expect(wa.contains(wb), `${a} must not contain ${b}`).toBe(false)
        // every focusable control and every label inside a wrapper maps to that wrapper's key
        for (const [k, w] of fields) {
          const probes = Array.from(w.querySelectorAll("label, input:not([type=hidden]), [role=checkbox], [role=group], button"))
          expect(probes.length).toBeGreaterThan(0)
          for (const p of probes) expect(keyOfTarget(p, fields), `${rname}/${client}: ${k}`).toBe(k)
        }
        // the title text sits inside the matching wrapper
        const titles: Record<string, string> = { name: "Name", age: "Age", has_allergies: "I have allergies", allergies: "Which ones" }
        for (const [k, t] of Object.entries(titles)) expect(fields.get(k)!.textContent).toContain(t)
        expect(fields.get("email")!.textContent).toMatch(/email/i)
        // click on the form background / outside maps to nothing
        expect(keyOfTarget(container.querySelector("form")!, fields)).toBeNull()
      })
    }
  })
}
