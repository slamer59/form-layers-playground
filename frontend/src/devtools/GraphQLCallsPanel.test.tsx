import "@/schema-form/test-utils"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { GraphQLCallsPanel } from "./GraphQLCallsPanel"

const KEY = "graphql-devtools.calls"

afterEach(() => {
  localStorage.removeItem(KEY)
  Reflect.deleteProperty(navigator, "clipboard")
  vi.unstubAllGlobals()
})

const queryCall = {
  id: "c1", at: new Date().toISOString(), operation: "Spec",
  query: "query Spec { spec { version } }", variables: "{\n  \"form\": \"registration\"\n}",
  response: "{\n  \"spec\": {\n    \"version\": 1\n  }\n}", ms: 12, ok: true,
}
const mutationCall = {
  id: "c2", at: new Date().toISOString(), operation: "SaveOverlay",
  query: "mutation SaveOverlay { saveOverlay { version } }", variables: "{\n  \"client\": \"acme\"\n}",
  response: "{\n  \"saveOverlay\": {\n    \"version\": 2\n  }\n}", ms: 30, ok: true,
}

describe("GraphQL calls panel", () => {
  it("shows query, variables and result for the selected call", async () => {
    localStorage.setItem(KEY, JSON.stringify([queryCall]))
    const user = userEvent.setup()
    render(<GraphQLCallsPanel />)

    expect(screen.getByText("GraphQL Devtools")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: /Spec/ }))

    const pane = (copyLabel: string) =>
      screen.getByRole("button", { name: copyLabel }).closest("div")?.parentElement
    expect(screen.getByLabelText("Query")).toHaveValue("query Spec { spec { version } }")
    expect(screen.getByLabelText("Variables")).toHaveValue(queryCall.variables)
    const highlighted = screen.getByLabelText("Query").previousElementSibling
    expect(highlighted?.textContent).toContain("query Spec")
    expect(highlighted?.querySelector("span")).not.toBeNull()
    expect(pane("Copy result")).toHaveTextContent('"version": 1')
    expect(screen.getByRole("button", { name: "Copy query" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Copy variables" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Copy result" })).toBeInTheDocument()
  })

  it("filters by name and by operation kind", async () => {
    localStorage.setItem(KEY, JSON.stringify([mutationCall, queryCall]))
    const user = userEvent.setup()
    render(<GraphQLCallsPanel />)

    await user.type(screen.getByLabelText("Filter calls"), "Save")
    expect(screen.getByRole("button", { name: /SaveOverlay/ })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Spec/ })).toBeNull()

    await user.clear(screen.getByLabelText("Filter calls"))
    await user.click(screen.getByRole("button", { name: /Mutation/ }))
    expect(screen.getByRole("button", { name: /SaveOverlay/ })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Spec/ })).toBeNull()
  })

  it("re-runs the selected call and records the result", async () => {
    localStorage.setItem(KEY, JSON.stringify([queryCall]))
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200, json: async () => ({ data: { spec: { version: 2 } } }),
    })
    vi.stubGlobal("fetch", fetchMock)
    const user = userEvent.setup()
    render(<GraphQLCallsPanel />)

    await user.click(screen.getByRole("button", { name: "Run selected call" }))
    await waitFor(() => expect(JSON.parse(localStorage.getItem(KEY) ?? "[]")).toHaveLength(2))

    const [fresh] = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    expect(fresh.operation).toBe("Spec")
    expect(fresh.response).toContain('"version": 2')
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it("runs with edited query and variables", async () => {
    localStorage.setItem(KEY, JSON.stringify([queryCall]))
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200, json: async () => ({ data: { spec: { version: 3 } } }),
    })
    vi.stubGlobal("fetch", fetchMock)
    const user = userEvent.setup()
    render(<GraphQLCallsPanel />)

    fireEvent.change(screen.getByLabelText("Query"), { target: { value: "query Spec { spec { schema } }" } })
    fireEvent.change(screen.getByLabelText("Variables"), { target: { value: '{"form":"feedback"}' } })
    await user.click(screen.getByRole("button", { name: "Run selected call" }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce())

    const sent = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(sent.query).toBe("query Spec { spec { schema } }")
    expect(sent.variables).toEqual({ form: "feedback" })
  })

  it("copies the selected call as a curl command", async () => {
    localStorage.setItem(KEY, JSON.stringify([queryCall]))
    const user = userEvent.setup()
    render(<GraphQLCallsPanel />)

    await user.click(screen.getByRole("button", { name: "Copy curl command" }))
    let curl = ""
    await waitFor(async () => {
      curl = await navigator.clipboard.readText()
      expect(curl).toContain("curl -s")
    })

    expect(curl).toContain("curl -s 'http://localhost:8001/graphql'")
    expect(curl).toContain("-H 'Content-Type: application/json'")
    expect(curl).toContain('"query":"query Spec { spec { version } }"')
    expect(curl).toContain('"variables":{"form":"registration"}')
  })

  it("shows the empty state and clears the history", async () => {
    localStorage.setItem(KEY, JSON.stringify([queryCall]))
    const user = userEvent.setup()
    render(<GraphQLCallsPanel />)

    await user.click(screen.getByRole("button", { name: "Clear" }))
    expect(screen.getByText(/No calls yet/)).toBeInTheDocument()
    expect(localStorage.getItem(KEY)).toBeNull()
  })
})
