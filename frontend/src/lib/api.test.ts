import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest"
import { getSpec, getTransport, setTransport } from "./api"

let fetchMock: Mock

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal("fetch", fetchMock)
  localStorage.clear()
  setTransport("rest")
})

afterEach(() => {
  vi.unstubAllGlobals()
  setTransport("rest")
})

const spec = { schema: {}, uischema: {}, rjsf: {}, version: 1 }

describe("transport switch", () => {
  it("defaults to REST", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => spec })
    await getSpec("registration", "acme")
    expect(fetchMock.mock.calls[0][0]).toBe("/api/forms/registration/acme/spec")
    expect(getTransport()).toBe("rest")
  })

  it("routes to /graphql after switching, and persists it", async () => {
    setTransport("graphql")
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: { spec } }) })
    await expect(getSpec("registration", "acme")).resolves.toEqual(spec)
    expect(fetchMock.mock.calls[0][0]).toBe("/graphql")
    expect(getTransport()).toBe("graphql")
    expect(localStorage.getItem("form-layers.transport")).toBe("graphql")
  })

  it("restores the stored choice on a fresh load", async () => {
    localStorage.setItem("form-layers.transport", "graphql")
    vi.resetModules()
    // Dynamic import is the point: the module reads localStorage once, at import time.
    const fresh = await import("./api")
    expect(fresh.getTransport()).toBe("graphql")
    expect(fresh.getSpec).toBeTypeOf("function")
  })
})
