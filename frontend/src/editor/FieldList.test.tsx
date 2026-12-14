import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { FieldCapability } from "@/lib/api"
import { catalogueFields, findCatalogueField } from "./catalogue"
import { FieldList } from "./FieldList"
import { InspectorBody } from "./InspectorBody"

const entry = (over: Partial<FieldCapability>): FieldCapability => ({
  type: "str", title: null, required: false, status: "editable", widgets: ["input", "textarea", "password"],
  default_widget: "input", overlay: ["label", "help", "hidden", "required", "span", "widget", "placeholder"],
  limits: {}, choices: null, note: "", ...over,
})

const fields: Record<string, FieldCapability> = {
  name: entry({ title: "Name", required: true }),
  address: entry({ type: "union", title: "Address", required: true, status: "limited", widgets: [], default_widget: "select", overlay: ["label", "help", "hidden"] }),
  "address.FR.city": entry({ title: "City", required: true, path: "address.city", parent: "address", branch: "FR" }),
  "address.FR.has_cedex": entry({ type: "bool", title: "Business address (CEDEX)", widgets: ["checkbox", "switch"], default_widget: "checkbox", overlay: ["label", "help", "hidden", "required", "span", "widget"], path: "address.has_cedex", parent: "address", branch: "FR" }),
  "address.FR.cedex": entry({ title: "CEDEX", path: "address.cedex", parent: "address", branch: "FR" }),
  "address.US.unit": entry({ title: "Unit", path: "address.unit", parent: "address", branch: "US" }),
  "address.JP.building": entry({ type: "bool", title: "Building or apartment block", widgets: ["checkbox", "switch"], default_widget: "checkbox", overlay: ["label", "help", "hidden", "required", "span", "widget"], path: "address.building", parent: "address", branch: "JP" }),
  "address.JP.building_name": entry({ title: "Building name", path: "address.building_name", parent: "address", branch: "JP" }),
}

/** Field list + inspector, wired the way FormWorkbench wires them (selection key = catalogue path). */
function Harness({ onChange }: { onChange: (saved: Record<string, unknown>) => void }) {
  const items = catalogueFields(fields)
  const [selected, setSelected] = useState<string | null>(null)
  const item = selected ? findCatalogueField(items, selected) : undefined
  return (
    <div>
      <FieldList items={items} selected={selected} onSelect={setSelected} />
      {item && (
        <InspectorBody
          fieldKey={item.key} entry={item.entry} overlay={{}} layerName="acme"
          onChange={(next) => onChange({ [item.key]: next })} onReset={() => {}}
        />
      )}
    </div>
  )
}

afterEach(cleanup)

describe("nested catalogue fields", () => {
  it("lists nested fields with their branch context", () => {
    render(<Harness onChange={() => {}} />)
    const cedex = screen.getByRole("button", { name: /^CEDEX/ })
    expect(cedex.textContent).toContain("address.cedex")
    expect(cedex.textContent).toContain("FR")
    expect(screen.getByRole("button", { name: /^Unit/ }).textContent).toContain("US")
    expect(screen.getByRole("button", { name: /^Building name/ }).textContent).toContain("JP")
  })

  it("selects a nested field with the catalogue path and saves that dotted overlay key", async () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    await userEvent.click(screen.getByRole("button", { name: /^CEDEX/ }))
    expect(screen.getAllByText("address.cedex").length).toBeGreaterThan(0)
    await userEvent.type(screen.getByLabelText("Label"), "CEDEX code")
    await userEvent.tab()
    expect(onChange).toHaveBeenCalledWith({ "address.cedex": { label: "CEDEX code" } })
  })
})
