import { act, cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { axe } from "vitest-axe"
import * as matchers from "vitest-axe/matchers"
import { StepperBar, type StepperBarProps } from "./Stepper"
import type { Step } from "./steps"

expect.extend(matchers)

const steps: Step[] = [
  { id: "a", title: "Account", description: "Who you are", fields: ["name"] },
  { id: "b", title: "Health", description: "Allergies", fields: ["allergies"] },
  { id: "c", title: "Notes", fields: ["comment"] },
]

// jsdom has no layout: lay the steps out left to right by DOM order so dnd-kit can measure.
beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const li = this.closest?.("[data-slot=stepper-item]")
    const all = [...document.querySelectorAll("[data-slot=stepper-item]")]
    const i = li ? all.indexOf(li) : 0
    const x = i * 150
    return { x, y: 0, top: 0, left: x, bottom: 40, right: x + 140, width: 140, height: 40, toJSON: () => ({}) } as DOMRect
  })
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

function Harness(p: Partial<StepperBarProps>) {
  const [active, setActive] = useState(p.activeId ?? "a")
  return <StepperBar steps={steps} activeId={active} onActiveChange={(id) => { setActive(id); p.onActiveChange?.(id) }} {...p} />
}
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 20)) })

describe("StepperBar semantics", () => {
  it("is a nav with an ordered list of buttons, aria-current on the active step only", () => {
    render(<Harness variant="side" activeId="b" />)
    expect(screen.getByRole("navigation", { name: "Form steps" })).toBeTruthy()
    expect(screen.getAllByRole("listitem")).toHaveLength(3)
    const current = screen.getAllByRole("button").filter((b) => b.getAttribute("aria-current") === "step")
    expect(current).toHaveLength(1)
    expect(current[0].textContent).toContain("Health")
  })
  it("says complete and has errors in text, not only by colour or icon", () => {
    render(<Harness statuses={{ a: "complete", b: "error" }} />)
    expect(screen.getByRole("button", { name: /Account.*complete/ })).toBeTruthy()
    expect(screen.getByRole("button", { name: /Health.*has errors/ })).toBeTruthy()
    expect(screen.getByRole("button", { name: /Notes/ }).textContent).not.toMatch(/complete|errors/)
  })
  it("side shows the description (and describes the button with it), top uses a tooltip", () => {
    const { unmount } = render(<Harness variant="side" />)
    expect(screen.getByText("Who you are")).toBeTruthy()
    expect(screen.getByRole("button", { name: /Account/ }).getAttribute("aria-describedby")).toBe(screen.getByText("Who you are").id)
    unmount()
    render(<Harness variant="top" />)
    expect(screen.queryByText("Who you are")).toBeNull()
    expect(screen.getByRole("button", { name: /Account/ }).getAttribute("title")).toBe("Who you are")
  })
  it("has no axe violations in both variants", async () => {
    for (const variant of ["side", "top"] as const) {
      const { container, unmount } = render(<Harness variant={variant} statuses={{ a: "complete", b: "error" }} onReorder={() => {}} />)
      expect(await axe(container, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } })).toHaveNoViolations()
      unmount()
    }
  })
})

describe("keyboard navigation", () => {
  it("roving tabindex: only the active step is tabbable", () => {
    render(<Harness variant="side" activeId="b" />)
    const tabbable = screen.getAllByRole("button").filter((b) => b.tabIndex === 0)
    expect(tabbable).toHaveLength(1)
    expect(tabbable[0].textContent).toContain("Health")
  })
  it("arrows, Home and End move focus without selecting; Enter / Space select", async () => {
    const onActiveChange = vi.fn()
    const u = userEvent.setup()
    render(<Harness variant="side" onActiveChange={onActiveChange} />)
    const btn = (n: RegExp) => screen.getByRole("button", { name: n })
    btn(/Account/).focus()
    await u.keyboard("{ArrowDown}")
    expect(document.activeElement).toBe(btn(/Health/))
    expect(btn(/Health/).tabIndex).toBe(0)
    expect(btn(/Account/).tabIndex).toBe(-1)
    await u.keyboard("{End}")
    expect(document.activeElement).toBe(btn(/Notes/))
    await u.keyboard("{ArrowRight}")
    expect(document.activeElement).toBe(btn(/Notes/))
    await u.keyboard("{Home}")
    expect(document.activeElement).toBe(btn(/Account/))
    expect(onActiveChange).not.toHaveBeenCalled()
    await u.keyboard("{ArrowUp}{ArrowDown}{Enter}")
    expect(onActiveChange).toHaveBeenLastCalledWith("b")
    await u.keyboard("{ArrowDown} ")
    expect(onActiveChange).toHaveBeenLastCalledWith("c")
  })
  it("skips disabled steps", async () => {
    const u = userEvent.setup()
    render(<StepperBar steps={[steps[0], { ...steps[1], disabled: true }, steps[2]]} activeId="a" onActiveChange={() => {}} />)
    screen.getByRole("button", { name: /Account/ }).focus()
    await u.keyboard("{ArrowRight}")
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /Notes/ }))
  })
  it("a click selects", async () => {
    const onActiveChange = vi.fn()
    render(<Harness onActiveChange={onActiveChange} />)
    await userEvent.setup().click(screen.getByRole("button", { name: /Notes/ }))
    expect(onActiveChange).toHaveBeenCalledWith("c")
  })
})

describe("reorder", () => {
  it("top variant has a labelled grip per step; side has none unless reorderable", () => {
    const { unmount } = render(<Harness variant="top" onReorder={() => {}} />)
    expect(screen.getByRole("button", { name: "Reorder Account" })).toBeTruthy()
    unmount()
    const side = render(<Harness variant="side" onReorder={() => {}} />)
    expect(screen.queryByRole("button", { name: /Reorder/ })).toBeNull()
    side.unmount()
    render(<Harness variant="side" reorderable onReorder={() => {}} />)
    expect(screen.getAllByRole("button", { name: /Reorder/ })).toHaveLength(3)
  })
  it("no grips without onReorder", () => {
    render(<Harness variant="top" />)
    expect(screen.queryByRole("button", { name: /Reorder/ })).toBeNull()
  })
  it("only the active step's grip is in the tab order", () => {
    render(<Harness variant="top" activeId="b" onReorder={() => {}} />)
    expect(screen.getAllByRole("button", { name: /Reorder/ }).filter((b) => b.tabIndex === 0).map((b) => b.getAttribute("aria-label"))).toEqual(["Reorder Health"])
  })
  it("moves a step by keyboard: Space, Arrow, Space calls onReorder with the new order", async () => {
    const onReorder = vi.fn()
    const u = userEvent.setup()
    render(<Harness variant="top" onReorder={onReorder} />)
    screen.getByRole("button", { name: "Reorder Account" }).focus()
    await u.keyboard(" ")
    await tick()
    await u.keyboard("{ArrowRight}")
    await tick()
    await u.keyboard(" ")
    await tick()
    expect(onReorder).toHaveBeenCalledTimes(1)
    expect(onReorder.mock.calls[0][0].map((s: Step) => s.id)).toEqual(["b", "a", "c"])
  })
  it("announces the drag position and instructions for screen readers", async () => {
    const u = userEvent.setup()
    render(<Harness variant="top" onReorder={() => {}} />)
    screen.getByRole("button", { name: "Reorder Account" }).focus()
    await u.keyboard(" ")
    await tick()
    expect(document.body.textContent).toMatch(/Step Account is over position 1 of 3/)
  })
  it("Escape cancels without calling onReorder", async () => {
    const onReorder = vi.fn()
    const u = userEvent.setup()
    render(<Harness variant="top" onReorder={onReorder} />)
    screen.getByRole("button", { name: "Reorder Account" }).focus()
    await u.keyboard(" ")
    await tick()
    await u.keyboard("{ArrowRight}")
    await tick()
    await u.keyboard("{Escape}")
    await tick()
    expect(onReorder).not.toHaveBeenCalled()
  })
})
