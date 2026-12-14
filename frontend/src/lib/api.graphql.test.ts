import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest"
import { graphqlApi } from "./api.graphql"

const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ data }) })

let fetchMock: Mock

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal("fetch", fetchMock)
  localStorage.removeItem("graphql-devtools.calls")
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function sent() {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
  return { url, body: JSON.parse(init.body as string) as { query: string; variables: Record<string, unknown> } }
}

describe("graphql transport", () => {
  it("fetches a spec with the edit-mode flag", async () => {
    const spec = { schema: { type: "object" }, uischema: {}, rjsf: {}, version: 1 }
    fetchMock.mockResolvedValueOnce(ok({ spec }))

    await expect(graphqlApi.getSpec("registration", "acme", true)).resolves.toEqual(spec)
    const { url, body } = sent()
    expect(url).toBe("/graphql")
    expect(body.variables).toEqual({ form: "registration", client: "acme", showHidden: true })
    expect(body.query).toContain("spec(form: $form, client: $client, showHidden: $showHidden)")
  })

  it("maps the type list back to snake_case", async () => {
    fetchMock.mockResolvedValueOnce(ok({ types: [{
      id: "int", python: "int", json: "integer", kind: "integer", defaultWidget: "input",
      widgets: ["input", "slider"], overlay: ["label"], status: "editable", note: "",
    }] }))

    const { types } = await graphqlApi.getTypes()
    expect(types).toEqual([{
      id: "int", python: "int", json: "integer", kind: "integer", default_widget: "input",
      widgets: ["input", "slider"], overlay: ["label"], status: "editable", note: "",
    }])
  })

  it("maps the field list to a record and drops null optionals", async () => {
    fetchMock.mockResolvedValueOnce(ok({ fields: [
      {
        name: "address.FR.postal_code", type: "str", title: null, required: true, status: "editable",
        widgets: ["input"], defaultWidget: "input", overlay: ["label"], limits: {}, choices: null,
        note: "", path: "address.postal_code", parent: "address", branch: "FR",
      },
      {
        name: "comment", type: "str", title: null, required: false, status: "editable",
        widgets: ["input", "textarea"], defaultWidget: "textarea", overlay: ["label"], limits: {},
        choices: null, note: "", path: null, parent: null, branch: null,
      },
    ] }))

    const { fields } = await graphqlApi.getFields("address")
    expect(fields["address.FR.postal_code"]).toEqual({
      type: "str", title: null, required: true, status: "editable", widgets: ["input"],
      default_widget: "input", overlay: ["label"], limits: {}, choices: null, note: "",
      path: "address.postal_code", parent: "address", branch: "FR",
    })
    expect(fields.comment).toEqual({
      type: "str", title: null, required: false, status: "editable", widgets: ["input", "textarea"],
      default_widget: "textarea", overlay: ["label"], limits: {}, choices: null, note: "",
    })
  })

  it("maps an overlay to the REST shape, keeping false and 0", async () => {
    fetchMock.mockResolvedValueOnce(ok({ overlay: {
      fields: [{ name: "age", label: null, help: null, placeholder: null, widget: "slider", hidden: false, span: 2, required: null, choices: null, min: 0, max: null }],
      order: null,
      layout: null,
      rules: [{ when: [{ field: "has_allergies", op: "eq", value: true }], show: ["allergies"], require: [] }],
    } }))

    await expect(graphqlApi.getOverlay("acme", "registration")).resolves.toEqual({
      fields: { age: { widget: "slider", hidden: false, span: 2, min: 0 } },
      rules: [{ when: [{ field: "has_allergies", op: "eq", value: true }], show: ["allergies"], require: [] }],
    })
  })

  it("sends an overlay as name-keyed inputs", async () => {
    fetchMock.mockResolvedValueOnce(ok({ saveOverlay: { version: 2, errors: [] } }))

    const overlay = {
      fields: { age: { min: 21 }, comment: { widget: "textarea" as const } },
      order: ["age"],
      layout: [{ columns: 2, fields: ["age"] }],
      rules: [{ when: [{ field: "has_allergies", op: "eq" as const, value: true }], show: ["allergies"], require: [] }],
    }
    await expect(graphqlApi.saveOverlay("acme", "registration", overlay)).resolves.toEqual({ version: 2 })
    expect(sent().body.variables).toEqual({
      client: "acme",
      form: "registration",
      overlay: {
        fields: [{ name: "age", min: 21 }, { name: "comment", widget: "textarea" }],
        order: ["age"],
        layout: [{ columns: 2, fields: ["age"] }],
        rules: [{ when: [{ field: "has_allergies", op: "eq", value: true }], show: ["allergies"], require: [] }],
      },
    })
  })

  it("turns refused overlays into the REST 422 shape", async () => {
    fetchMock.mockResolvedValueOnce(ok({ saveOverlay: { version: null, errors: ["max 200 is looser than code (120)"] } }))

    const refusal = await graphqlApi.saveOverlay("acme", "registration", {}).then(
      () => { throw new Error("expected the overlay to be refused") },
      (e: { status: number; body: { detail: string[] } }) => e,
    )
    expect(refusal.status).toBe(422)
    expect(refusal.body.detail).toEqual(["max 200 is looser than code (120)"])
  })

  it("records the query and the response for the devtools panel", async () => {
    const spec = { schema: { type: "object" }, uischema: {}, rjsf: {}, version: 1 }
    fetchMock.mockResolvedValueOnce(ok({ spec }))

    await graphqlApi.getSpec("registration", "acme")

    const [call] = JSON.parse(localStorage.getItem("graphql-devtools.calls") ?? "[]")
    expect(call.operation).toBe("Spec")
    expect(call.query).toContain("spec(form: $form")
    expect(JSON.parse(call.variables)).toEqual({ form: "registration", client: "acme", showHidden: false })
    expect(JSON.parse(call.response)).toEqual({ spec })
    expect(call.ok).toBe(true)
  })

  it("surfaces GraphQL errors as rejected promises", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true, status: 200, json: async () => ({ errors: [{ message: "unknown form 'nope'" }] }),
    })

    await expect(graphqlApi.getSpec("nope", "acme")).rejects.toThrow("unknown form 'nope'")

    const [call] = JSON.parse(localStorage.getItem("graphql-devtools.calls") ?? "[]")
    expect(call.ok).toBe(false)
    expect(call.errors).toEqual(["unknown form 'nope'"])
    expect(JSON.parse(call.response)).toBeNull()
  })

  it("wraps validation errors like REST", async () => {
    fetchMock.mockResolvedValueOnce(ok({ validate: [{ path: ["age"], message: "Input should be >= 18" }] }))

    await expect(graphqlApi.validate("registration", "acme", { age: 16 })).resolves.toEqual({
      errors: [{ path: ["age"], message: "Input should be >= 18" }],
    })
    expect(sent().body.variables).toEqual({ form: "registration", client: "acme", values: { age: 16 } })
  })
})
