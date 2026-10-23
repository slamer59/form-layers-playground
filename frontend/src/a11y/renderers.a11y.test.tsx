// Accessibility of what every renderer outputs, checked with axe-core (jsdom: structure, names, ARIA;
// colour contrast needs a real browser, see scripts/a11y.mjs).
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { axe } from "vitest-axe"
import * as matchers from "vitest-axe/matchers"
import { JsonFormsRenderer } from "@/renderers/jsonforms"
import { RjsfRenderer } from "@/renderers/rjsf"
import { TanstackFormRenderer } from "@/renderers/tanstack"
import acme from "../../../fixtures/registration.acme.json"
import globex from "../../../fixtures/registration.globex.json"
import showcase from "../../../fixtures/showcase.globex.json"

expect.extend(matchers)
afterEach(cleanup)

const fixtures = { "registration (acme)": acme, "registration (globex)": globex, showcase }
const renderers = {
  tanstack: (f: typeof acme) => <TanstackFormRenderer schema={f.schema as never} uischema={f.uischema as never} value={{}} onChange={() => {}} />,
  rjsf: (f: typeof acme) => <RjsfRenderer schema={f.schema as never} uischema={f.uischema as never} rjsf={f.rjsf as never} value={{}} onChange={() => {}} />,
  jsonforms: (f: typeof acme) => <JsonFormsRenderer schema={f.schema as never} uischema={f.uischema as never} value={{}} onChange={() => {}} />,
}

describe("axe: no violations in the rendered forms", () => {
  for (const [rname, make] of Object.entries(renderers)) {
    for (const [fname, fixture] of Object.entries(fixtures)) {
      // Known third-party defects in @rjsf/shadcn (slider thumb without a name, cmdk aria-controls): flips to a
      // failure when upstream fixes them, so this stays honest instead of silently skipped.
      const known = rname === "rjsf" && fname === "showcase"
      const run = known ? it.fails : it
      run(`${rname} · ${fname}`, async () => {
        const { container } = render(make(fixture as typeof acme))
        // colour-contrast and region need layout and a full page: they are covered by scripts/a11y.mjs
        const results = await axe(container, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } })
        expect(results).toHaveNoViolations()
      })
    }
  }
})
