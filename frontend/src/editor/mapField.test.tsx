import { cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { JsonFormsRenderer } from "@/renderers/jsonforms"
import { RjsfRenderer } from "@/renderers/rjsf"
import { TanstackFormRenderer } from "@/renderers/tanstack"
import address from "../../../fixtures/address.acme.json"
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

describe("nested fields (address fixture)", () => {
  const idx = buildIndex(address.schema, address.uischema)

  it("indexes options.detail Controls as dotted keys, deduplicated", () => {
    expect(idx.top).toEqual(["name", "address", "ship_to_other", "billing_address"])
    expect(idx.keys).toContain("address.cedex")
    expect(idx.keys).toContain("address.unit")
    expect(idx.keys).toContain("address.building_name")
    expect(idx.keys).toContain("billing_address.cedex")
    expect(idx.keys).toContain("billing_address.unit")
    expect(new Set(idx.keys).size).toBe(idx.keys.length)
    expect(idx.keys.filter((k) => k === "address.cedex")).toHaveLength(1)
  })

  it("labels nested keys from Controls and branch schema titles, scoping shared ones", () => {
    expect(idx.labels.get("cedex code")).toBe("address.cedex")
    expect(idx.labels.get("apartment or unit")).toBe("address.unit")
    expect(idx.labels.get("unit")).toBeUndefined()
    expect(idx.labelKeys.get("unit")?.sort()).toEqual(["address.unit", "billing_address.unit"])
    expect(idx.labelKeys.get("building name")?.sort()).toEqual(["address.building_name", "billing_address.building_name"])
  })

  it("maps fully-qualified JSON Forms ids and nested RJSF ids, boundary-aware", () => {
    const keys = ["address", "address.cedex", "address.unit", "billing_address", "billing_address.unit"]
    expect(keyFromId("#/properties/address/properties/cedex", keys)).toBe("address.cedex")
    expect(keyFromId("#/properties/address/properties/cedex-label", keys)).toBe("address.cedex")
    expect(keyFromId("#/properties/billing_address/properties/unit", keys)).toBe("billing_address.unit")
    expect(keyFromId("root_address_cedex", keys)).toBe("address.cedex")
    expect(keyFromId("root_address_cedex__error", keys)).toBe("address.cedex")
    expect(keyFromId("root_billing_address_unit", keys)).toBe("billing_address.unit")
    expect(keyFromId("root_address_country", keys)).toBe("address")
  })
})

const ADDRESS_VALUES: Record<string, Record<string, unknown>> = {
  fr: {
    address: { country: "FR", has_cedex: true, cedex: "75001" },
    ship_to_other: true,
    billing_address: { country: "US", apartment: true, unit: "Apt 4B" },
  },
  us: { address: { country: "US", apartment: true, unit: "Apt 4B" }, ship_to_other: false },
  jp: { address: { country: "JP", building: true, building_name: "Hikari Heights" }, ship_to_other: false },
  hidden: { address: { country: "FR", has_cedex: false }, ship_to_other: false },
}

const ADDRESS_RENDERERS = { tanstack: TanstackFormRenderer, rjsf: RjsfRenderer, jsonforms: JsonFormsRenderer } as const

function renderedAddress(Comp: (typeof ADDRESS_RENDERERS)[keyof typeof ADDRESS_RENDERERS], value: Record<string, unknown>) {
  return render(
    <Comp schema={address.schema as never} uischema={address.uischema as never} rjsf={address.rjsf as never} value={value} onChange={() => {}} errors={[]} />,
  )
}

/** The focusable control inside a located wrapper (its id/name differs per renderer). */
const controlIn = (fields: Map<string, HTMLElement>, key: string) =>
  fields.get(key)?.querySelector<HTMLElement>("input:not([type=hidden]), button, [role=checkbox]") ?? null

for (const [rname, Comp] of Object.entries(ADDRESS_RENDERERS)) {
  describe(`${rname} nested DOM mapping (address fixture)`, () => {
    it("locates the selected FR branch CEDEX and the billing US branch unit", async () => {
      const { container } = renderedAddress(Comp, ADDRESS_VALUES.fr)
      await waitFor(() => expect(container.querySelector("label")).toBeTruthy())
      const fields = locateFields(container, buildIndex(address.schema, address.uischema))
      expect(fields.has("address.cedex")).toBe(true)
      expect(fields.has("billing_address.unit")).toBe(true)
      expect(fields.has("address.unit")).toBe(false)
      expect(fields.has("billing_address.cedex")).toBe(false)
      // a nested wrapper is inside its top-level field, and a click on the control maps to the nested key
      expect(fields.get("address")!.contains(fields.get("address.cedex")!)).toBe(true)
      expect(keyOfTarget(controlIn(fields, "address.cedex")!, fields)).toBe("address.cedex")
      expect(keyOfTarget(controlIn(fields, "billing_address.unit")!, fields)).toBe("billing_address.unit")
    })

    it("locates the US unit and JP building_name of a delivery address", async () => {
      const us = renderedAddress(Comp, ADDRESS_VALUES.us)
      await waitFor(() => expect(us.container.querySelector("label")).toBeTruthy())
      const usFields = locateFields(us.container, buildIndex(address.schema, address.uischema))
      expect(usFields.has("address.unit")).toBe(true)
      expect(keyOfTarget(controlIn(usFields, "address.unit")!, usFields)).toBe("address.unit")
      cleanup()

      const jp = renderedAddress(Comp, ADDRESS_VALUES.jp)
      await waitFor(() => expect(jp.container.querySelector("label")).toBeTruthy())
      const jpFields = locateFields(jp.container, buildIndex(address.schema, address.uischema))
      expect(jpFields.has("address.building_name")).toBe(true)
      expect(jpFields.has("address.cedex")).toBe(false)
    })

    it("skips nested Controls hidden by a SHOW rule", async () => {
      const { container } = renderedAddress(Comp, ADDRESS_VALUES.hidden)
      await waitFor(() => expect(container.querySelector("label")).toBeTruthy())
      const fields = locateFields(container, buildIndex(address.schema, address.uischema))
      expect(fields.has("address.cedex")).toBe(false)
      expect(fields.has("billing_address.unit")).toBe(false)
    })
  })
}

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

describe("stacked union sections (edit mode)", () => {
  type Json = Record<string, unknown>

  function previewSpec() {
    const schema = structuredClone(address.schema) as Json
    const uischema = structuredClone(address.uischema) as Json
    const elements = (uischema.elements ?? []) as Json[]
    const control = elements
      .flatMap((e) => (e.elements as Json[] | undefined) ?? [e])
      .find((e) => e.scope === "#/properties/address")!
    const options: Json = { ...((control.options ?? {}) as Json), previewBranches: true }
    control.options = options
    const detail = options.detail as { elements?: Json[] }
    const seen = new Set((detail.elements ?? []).map((e) => e.scope))
    const defs = schema.$defs as Json
    const union = (schema.properties as Json).address as Json
    for (const member of union.oneOf as Json[]) {
      const branch = defs[String(member.$ref).split("/").pop()!] as Json
      for (const child of Object.keys(branch.properties as Json)) {
        if (child === "country") continue
        const scope = `#/properties/address/properties/${child}`
        if (seen.has(scope)) continue
        seen.add(scope)
        detail.elements = [...(detail.elements ?? []), { type: "Control", scope, options: {} }]
      }
    }
    return { schema, uischema }
  }

  it("yields one box per duplicated dotted key, on its first rendered section", async () => {
    const { schema, uischema } = previewSpec()
    const { container } = render(
      <TanstackFormRenderer
        schema={schema as never}
        uischema={uischema as never}
        value={{ address: { country: "FR", street: "1 rue X", postal_code: "75001", city: "Paris" } }}
        onChange={() => {}}
      />,
    )
    await waitFor(() => expect(container.querySelectorAll('[data-slot="field-section"]').length).toBe(4))
    const idx = buildIndex(schema, uischema)
    expect(idx.keys.filter((k) => k === "address.street")).toHaveLength(1)
    const fields = locateFields(container, idx)
    const sections = Array.from(container.querySelectorAll<HTMLElement>('[data-slot="field-section"]'))
    const street = fields.get("address.street")!
    expect(street).toBeTruthy()
    expect(sections[0].contains(street)).toBe(true)
    expect(sections[1].contains(street)).toBe(false)
    expect(keyOfTarget(controlIn(fields, "address.street")!, fields)).toBe("address.street")
  })

  it("first occurrence wins when the same label/id repeats in two sections", () => {
    const root = document.createElement("div")
    root.innerHTML = `
      <section data-section="1"><label for="street">Street</label><input id="street"></section>
      <section data-section="2"><label for="street">Street</label><input id="street"></section>`
    document.body.append(root)
    const idx = {
      keys: ["address", "address.street"],
      top: ["address"],
      labels: new Map([["street", "address.street"]]),
      labelKeys: new Map([["street", ["address.street"]]]),
    }
    const fields = locateFields(root, idx)
    const street = fields.get("address.street")!
    expect(root.querySelector('[data-section="1"]')!.contains(street)).toBe(true)
    expect(root.querySelector('[data-section="2"]')!.contains(street)).toBe(false)
    root.remove()
  })
})
