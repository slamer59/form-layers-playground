// Presentation-only registry of shadcn "Form & Input" components (https://ui.shadcn.com/llms.txt):
// labels, doc slugs and the showcase field each demo renders. It deliberately says nothing about which
// widgets a type accepts — that is GET /api/types + GET /api/forms/{form}/fields (Python's WIDGETS).
// `status` describes how far the three renderers go today (a renderer capability, not a type catalogue).
export type WidgetStatus = "ready" | "partial" | "planned"
export type WidgetItem = { slug: string; label: string; field?: string; status: WidgetStatus; note?: string }

export const WIDGET_ITEMS: WidgetItem[] = [
  { slug: "input", label: "Input", field: "input_text", status: "ready" },
  { slug: "input-number", label: "Input (number)", field: "input_number", status: "ready", note: "Input with type=number" },
  { slug: "textarea", label: "Textarea", field: "textarea", status: "ready" },
  { slug: "password", label: "Input (password)", field: "password", status: "ready", note: "Input with type=password" },
  { slug: "checkbox", label: "Checkbox", field: "checkbox", status: "ready" },
  { slug: "switch", label: "Switch", field: "switch", status: "ready", note: "shadcn Switch in all three renderers" },
  { slug: "radio-group", label: "Radio Group", field: "radio", status: "ready" },
  { slug: "select", label: "Select", field: "select", status: "ready" },
  { slug: "combobox", label: "Combobox", field: "combobox", status: "ready", note: "searchable Command popover in all three" },
  { slug: "slider", label: "Slider", field: "slider", status: "ready" },
  { slug: "date-picker", label: "Date Picker", field: "date_", status: "ready", note: "shadcn Calendar in a popover" },
  { slug: "checkboxes", label: "Checkbox list", field: "checkboxes", status: "ready", note: "list[Literal] as Checkboxes" },
  { slug: "multiselect", label: "Multi-select", field: "multiselect", status: "ready", note: "checkbox list emitting an array in all three" },
  { slug: "input-group", label: "Input Group", field: "input_group", status: "ready", note: "input with prefix/suffix addons" },
  { slug: "input-otp", label: "Input OTP", field: "input_otp", status: "ready", note: "constrained str with a pattern" },
  { slug: "native-select", label: "Native Select", field: "native_select", status: "ready" },
  { slug: "calendar", label: "Calendar", status: "planned", note: "inline date selection; used by the Date Picker until it gets its own widget" },
  { slug: "toggle", label: "Toggle", field: "toggle", status: "ready" },
  { slug: "toggle-group", label: "Toggle Group", field: "toggle_group", status: "ready", note: "Literal as segmented buttons" },
]

export const docUrl = (slug: string) => `https://ui.shadcn.com/docs/components/${slug.replace("input-number", "input").replace("password", "input").replace("checkboxes", "checkbox").replace("multiselect", "combobox")}`
