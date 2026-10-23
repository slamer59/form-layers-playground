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
  { slug: "switch", label: "Switch", field: "switch", status: "partial", note: "RJSF draws it as a checkbox" },
  { slug: "radio-group", label: "Radio Group", field: "radio", status: "ready" },
  { slug: "select", label: "Select", field: "select", status: "ready" },
  { slug: "combobox", label: "Combobox", field: "combobox", status: "partial", note: "plain select in all three, no search yet" },
  { slug: "slider", label: "Slider", field: "slider", status: "ready" },
  { slug: "date-picker", label: "Date Picker", field: "date_", status: "partial", note: "native date input, no shadcn Calendar yet" },
  { slug: "checkboxes", label: "Checkbox list", field: "checkboxes", status: "ready", note: "list[Literal] as Checkboxes" },
  { slug: "multiselect", label: "Multi-select", field: "multiselect", status: "partial", note: "chips in TanStack, empty dropdown in RJSF" },
  { slug: "input-group", label: "Input Group", status: "planned", note: "input with prefix/suffix addons" },
  { slug: "input-otp", label: "Input OTP", status: "planned", note: "constrained str with a pattern" },
  { slug: "native-select", label: "Native Select", status: "planned" },
  { slug: "calendar", label: "Calendar", status: "planned", note: "inline date selection" },
  { slug: "toggle", label: "Toggle", status: "planned" },
  { slug: "toggle-group", label: "Toggle Group", status: "planned", note: "Literal or list[Literal] as segmented buttons" },
]

export const docUrl = (slug: string) => `https://ui.shadcn.com/docs/components/${slug.replace("input-number", "input").replace("password", "input").replace("checkboxes", "checkbox").replace("multiselect", "combobox")}`
