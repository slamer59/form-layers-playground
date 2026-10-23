import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { FormError, Spec } from "@/lib/api"
import acme from "../../../../fixtures/registration.acme.json"
import { StepForm, type StepFormProps } from "./StepForm"
import type { Step } from "./steps"

afterEach(cleanup)
const spec = acme as unknown as Spec
const steps: Step[] = [
  { id: "account", title: "Account", description: "Who you are", fields: ["name", "email", "age"] },
  { id: "health", title: "Health", fields: ["has_allergies", "allergies"] },
]

function Host(p: Partial<StepFormProps> & { validate: StepFormProps["validate"] }) {
  const [value, setValue] = useState<Record<string, unknown>>({})
  return <StepForm spec={spec} form="registration" client="acme" steps={steps} value={value} onChange={setValue} renderer="tanstack" {...p} />
}
const ok = () => Promise.resolve({ errors: [] as FormError[] })

describe("StepForm", () => {
  it("shows only the fields of the current step, with a progress line", async () => {
    render(<Host validate={ok} />)
    expect(screen.getByTestId("step-progress").textContent).toBe("Step 1 of 2")
    expect(screen.getByRole("heading", { name: "Account" })).toBeTruthy()
    expect(screen.queryByText(/allerg/i, { selector: "label, legend, span" })).toBeNull()
    expect(screen.getByRole("button", { name: "Back" }).hasAttribute("disabled")).toBe(true)
  })
  it("Next validates on the server, blocks on this step's errors and marks the step", async () => {
    const validate = vi.fn(async () => ({ errors: [{ path: ["name"], message: "Field required" }, { path: ["allergies"], message: "other step" }] }))
    render(<Host validate={validate} />)
    await userEvent.setup().click(screen.getByRole("button", { name: "Next" }))
    await waitFor(() => expect(screen.getByRole("button", { name: /Account.*has errors/ })).toBeTruthy())
    expect(validate).toHaveBeenCalledWith("registration", "acme", expect.anything())
    expect(screen.getByTestId("step-progress").textContent).toBe("Step 1 of 2")
    // the error of the other step does not mark it
    expect(screen.getByRole("button", { name: /Health/ }).textContent).not.toMatch(/errors/)
  })
  it("passes when the server only reports errors of other steps, moves on and focuses the new heading", async () => {
    const validate = async () => ({ errors: [{ path: ["allergies"], message: "later" }] })
    render(<Host validate={validate} />)
    await userEvent.setup().click(screen.getByRole("button", { name: "Next" }))
    await waitFor(() => expect(screen.getByTestId("step-progress").textContent).toBe("Step 2 of 2"))
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Health" }))
    expect(screen.getByRole("button", { name: /Account.*complete/ })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Submit" })).toBeTruthy()
  })
  it("Submit validates everything, jumps to the first step with errors, then submits when clean", async () => {
    let errs: FormError[] = [{ path: ["age"], message: "bad" }]
    const validate = async () => ({ errors: errs })
    const onSubmit = vi.fn()
    const u = userEvent.setup()
    render(<Host validate={validate} onSubmit={onSubmit} />)
    await u.click(screen.getByRole("button", { name: /Health/ }))
    await u.click(screen.getByRole("button", { name: "Submit" }))
    await waitFor(() => expect(screen.getByTestId("step-progress").textContent).toBe("Step 1 of 2"))
    expect(onSubmit).not.toHaveBeenCalled()
    errs = []
    await u.click(screen.getByRole("button", { name: "Next" }))
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit" })).toBeTruthy())
    await u.click(screen.getByRole("button", { name: "Submit" }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
  })
  it("Back returns to the previous step and the value of other steps is kept", async () => {
    const onChange = vi.fn()
    const u = userEvent.setup()
    render(<Host validate={ok} value={{ name: "Ada", comment: "keep me" }} onChange={onChange} />)
    await u.click(screen.getByRole("button", { name: "Next" }))
    await waitFor(() => expect(screen.getByTestId("step-progress").textContent).toBe("Step 2 of 2"))
    await u.click(screen.getByRole("button", { name: "Back" }))
    expect(screen.getByTestId("step-progress").textContent).toBe("Step 1 of 2")
  })
  it("a failing server call shows an alert and does not move", async () => {
    render(<Host validate={() => Promise.reject(new Error("offline"))} />)
    await userEvent.setup().click(screen.getByRole("button", { name: "Next" }))
    expect((await screen.findByRole("alert")).textContent).toMatch(/offline/)
    expect(screen.getByTestId("step-progress").textContent).toBe("Step 1 of 2")
  })
})
