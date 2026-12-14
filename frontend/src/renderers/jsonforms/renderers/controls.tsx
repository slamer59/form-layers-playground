import {
  and,
  isBooleanControl,
  isDateControl,
  isEnumControl,
  isIntegerControl,
  isNumberControl,
  isStringControl,
  optionIs,
  or,
  rankWith,
  schemaMatches,
  uiTypeIs,
  type ControlProps,
  type JsonSchema,
  type RankedTester,
} from '@jsonforms/core'
import { withJsonFormsControlProps } from '@jsonforms/react'
import { Checkbox } from '@/components/ui/checkbox'
import { Combobox } from '@/components/ui/combobox'
import { DatePicker } from '@/components/ui/date-picker'
import { Input } from '@/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '@/components/ui/input-group'
import { InputOTP } from '@/components/ui/input-otp'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Toggle } from '@/components/ui/toggle'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { ControlShell, getOpts } from '../cells/ControlShell'

const empty = (v: string) => (v === '' ? undefined : v)
const enumOf = (p: ControlProps): string[] => (p.schema.enum ?? []) as string[]

// ---- text / textarea / date
const TextControl = (p: ControlProps) => (
  <ControlShell p={p}>
    <Input
      id={p.id}
      value={p.data ?? ''}
      placeholder={getOpts(p).placeholder}
      disabled={!p.enabled}
      aria-invalid={!!p.errors}
      onChange={(e) => p.handleChange(p.path, empty(e.target.value))}
    />
  </ControlShell>
)
const TextareaControl = (p: ControlProps) => (
  <ControlShell p={p}>
    <Textarea
      id={p.id}
      value={p.data ?? ''}
      placeholder={getOpts(p).placeholder}
      disabled={!p.enabled}
      onChange={(e) => p.handleChange(p.path, empty(e.target.value))}
    />
  </ControlShell>
)
const DateControl = (p: ControlProps) => (
  <ControlShell p={p}>
    <Input
      id={p.id}
      type="date"
      value={p.data ?? ''}
      disabled={!p.enabled}
      onChange={(e) => p.handleChange(p.path, empty(e.target.value))}
    />
  </ControlShell>
)

// ---- number / integer / slider
const NumberControl = (p: ControlProps) => (
  <ControlShell p={p}>
    <Input
      id={p.id}
      type="number"
      step={p.schema.type === 'integer' ? 1 : 'any'}
      min={p.schema.minimum}
      max={p.schema.maximum}
      value={p.data ?? ''}
      placeholder={getOpts(p).placeholder}
      disabled={!p.enabled}
      onChange={(e) => p.handleChange(p.path, e.target.value === '' ? undefined : Number(e.target.value))}
    />
  </ControlShell>
)
const SliderControl = (p: ControlProps) => {
  const min = p.schema.minimum ?? 0
  const max = p.schema.maximum ?? 100
  const v = typeof p.data === 'number' ? p.data : min
  return (
    <ControlShell p={p}>
      <div className="flex items-center gap-3">
        <Slider
          id={p.id}
          min={min}
          max={max}
          step={p.schema.type === 'integer' ? 1 : (p.schema.multipleOf ?? 0.01)}
          value={[v]}
          disabled={!p.enabled}
          onValueChange={(val) => p.handleChange(p.path, Array.isArray(val) ? val[0] : val)}
        />
        <span className="w-10 text-right text-sm tabular-nums" data-testid="slider-value">
          {v}
        </span>
      </div>
    </ControlShell>
  )
}

// ---- boolean
const CheckboxControl = (p: ControlProps) => (
  <ControlShell p={p} inlineLabel>
    <Checkbox
      id={p.id}
      checked={!!p.data}
      disabled={!p.enabled}
      onCheckedChange={(c) => p.handleChange(p.path, !!c)}
    />
  </ControlShell>
)
const SwitchControl = (p: ControlProps) => (
  <ControlShell p={p} inlineLabel>
    <Switch id={p.id} checked={!!p.data} disabled={!p.enabled} onCheckedChange={(c) => p.handleChange(p.path, !!c)} />
  </ControlShell>
)

// ---- enum
const RadioControl = (p: ControlProps) => (
  <ControlShell p={p}>
    <RadioGroup value={p.data ?? ''} onValueChange={(v) => p.handleChange(p.path, v)}>
      {enumOf(p).map((o) => (
        <div key={o} className="flex items-center gap-2">
          <RadioGroupItem id={`${p.id}-${o}`} value={o} />
          <Label htmlFor={`${p.id}-${o}`}>{o}</Label>
        </div>
      ))}
    </RadioGroup>
  </ControlShell>
)
const SelectControl = (p: ControlProps) => (
  <ControlShell p={p}>
    <Select value={p.data ?? null} onValueChange={(v) => p.handleChange(p.path, v ?? undefined)}>
      <SelectTrigger id={p.id} className="w-full">
        <SelectValue placeholder={getOpts(p).placeholder ?? 'Select...'} />
      </SelectTrigger>
      <SelectContent>
        {enumOf(p).map((o) => (
          <SelectItem key={o} value={o}>
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </ControlShell>
)

// ---- array of enum -> checkbox list (widgets: checkboxes | multiselect)
const itemsEnum = (s: JsonSchema): string[] =>
  ((s.items && !Array.isArray(s.items) ? (s.items as JsonSchema).enum : undefined) ?? []) as string[]
const MultiControl = (p: ControlProps) => {
  const cur: string[] = Array.isArray(p.data) ? p.data : []
  const toggle = (o: string, on: boolean) => {
    const next = on ? [...cur, o] : cur.filter((x) => x !== o)
    p.handleChange(p.path, next.length ? next : undefined)
  }
  return (
    <ControlShell p={p}>
      <div className="flex flex-col gap-2" role="group" aria-label={p.label}>
        {itemsEnum(p.schema).map((o) => (
          <div key={o} className="flex items-center gap-2">
            <Checkbox id={`${p.id}-${o}`} checked={cur.includes(o)} onCheckedChange={(c) => toggle(o, !!c)} />
            <Label htmlFor={`${p.id}-${o}`}>{o}</Label>
          </div>
        ))}
      </div>
    </ControlShell>
  )
}

// ---- searchable combobox / calendar date picker
const ComboboxControl = (p: ControlProps) => (
  <ControlShell p={p}>
    <Combobox
      id={p.id}
      value={p.data}
      options={enumOf(p).map((o) => ({ value: o, label: o }))}
      onChange={(v) => p.handleChange(p.path, v)}
      placeholder={getOpts(p).placeholder}
      disabled={!p.enabled}
      invalid={!!p.errors}
      ariaLabel={p.label}
    />
  </ControlShell>
)
const DatePickerControl = (p: ControlProps) => (
  <ControlShell p={p}>
    <DatePicker
      id={p.id}
      value={typeof p.data === 'string' ? p.data : undefined}
      onChange={(v) => p.handleChange(p.path, v)}
      placeholder={getOpts(p).placeholder}
      disabled={!p.enabled}
      invalid={!!p.errors}
      ariaLabel={p.label}
    />
  </ControlShell>
)

// ---- toggle / toggle group / native select
const ToggleControl = (p: ControlProps) => (
  <ControlShell p={p} inlineLabel>
    <Toggle
      id={p.id}
      type="button"
      variant="outline"
      pressed={!!p.data}
      onPressedChange={(v) => p.handleChange(p.path, v)}
      disabled={!p.enabled}
      aria-label={p.label}
    >
      {p.data ? 'On' : 'Off'}
    </Toggle>
  </ControlShell>
)
const ToggleGroupControl = (p: ControlProps) => {
  const options = enumOf(p)
  return (
    <ControlShell p={p}>
      <ToggleGroup
        id={p.id}
        type="single"
        value={p.data === undefined ? '' : String(p.data)}
        onValueChange={(next) =>
          p.handleChange(
            p.path,
            next === '' ? undefined : options.find((o) => String(o) === next),
          )
        }
        disabled={!p.enabled}
        aria-label={p.label}
      >
        {options.map((o) => (
          <ToggleGroupItem key={o} value={String(o)}>
            {o}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </ControlShell>
  )
}
const NativeSelectControl = (p: ControlProps) => (
  <ControlShell p={p}>
    <NativeSelect
      id={p.id}
      value={p.data === undefined ? '' : String(p.data)}
      disabled={!p.enabled}
      aria-label={p.label}
      aria-invalid={!!p.errors || undefined}
      onChange={(e) => p.handleChange(p.path, empty(e.target.value))}
    >
      <option value="">{getOpts(p).placeholder ?? 'Select...'}</option>
      {enumOf(p).map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </NativeSelect>
  </ControlShell>
)

// ---- input OTP / input group
const InputOtpControl = (p: ControlProps) => (
  <ControlShell p={p}>
    <InputOTP
      id={p.id}
      value={typeof p.data === 'string' ? p.data : ''}
      onValueChange={(v) => p.handleChange(p.path, v || undefined)}
      disabled={!p.enabled}
      invalid={!!p.errors}
    />
  </ControlShell>
)
const InputGroupControl = (p: ControlProps) => {
  const numeric = p.schema.type === 'number' || p.schema.type === 'integer'
  return (
    <ControlShell p={p}>
      <InputGroup>
        <InputGroupAddon>
          <InputGroupText>https://</InputGroupText>
        </InputGroupAddon>
        <InputGroupInput
          id={p.id}
          type={numeric ? 'number' : 'text'}
          value={p.data ?? ''}
          placeholder={getOpts(p).placeholder}
          disabled={!p.enabled}
          aria-invalid={!!p.errors || undefined}
          onChange={(e) =>
            p.handleChange(
              p.path,
              e.target.value === ''
                ? undefined
                : numeric
                  ? Number(e.target.value)
                  : e.target.value,
            )
          }
        />
      </InputGroup>
    </ControlShell>
  )
}

const widgetIs = (w: string) => optionIs('widget', w)
const isEnumArray = schemaMatches((s) => s.type === 'array' && !!itemsEnum(s).length)
const control = uiTypeIs('Control')

export const controlRenderers: { tester: RankedTester; renderer: React.ComponentType<ControlProps> }[] = [
  { tester: rankWith(2, and(control, isStringControl)), renderer: TextControl },
  { tester: rankWith(5, and(control, isStringControl, widgetIs('textarea'))), renderer: TextareaControl },
  { tester: rankWith(6, and(control, isStringControl, widgetIs('input-otp'))), renderer: InputOtpControl },
  { tester: rankWith(6, and(control, isStringControl, widgetIs('input-group'))), renderer: InputGroupControl },
  { tester: rankWith(4, and(control, isDateControl)), renderer: DateControl },
  { tester: rankWith(6, and(control, isDateControl, widgetIs('date'))), renderer: DatePickerControl },
  { tester: rankWith(2, and(control, or(isNumberControl, isIntegerControl))), renderer: NumberControl },
  { tester: rankWith(6, and(control, or(isNumberControl, isIntegerControl), widgetIs('input-group'))), renderer: InputGroupControl },
  { tester: rankWith(6, and(control, or(isNumberControl, isIntegerControl), widgetIs('slider'))), renderer: SliderControl },
  { tester: rankWith(2, and(control, isBooleanControl)), renderer: CheckboxControl },
  { tester: rankWith(6, and(control, isBooleanControl, widgetIs('switch'))), renderer: SwitchControl },
  { tester: rankWith(6, and(control, isBooleanControl, widgetIs('toggle'))), renderer: ToggleControl },
  { tester: rankWith(3, and(control, isEnumControl)), renderer: SelectControl },
  { tester: rankWith(6, and(control, isEnumControl, widgetIs('radio'))), renderer: RadioControl },
  { tester: rankWith(6, and(control, isEnumControl, widgetIs('combobox'))), renderer: ComboboxControl },
  { tester: rankWith(6, and(control, isEnumControl, widgetIs('toggle-group'))), renderer: ToggleGroupControl },
  { tester: rankWith(6, and(control, isEnumControl, widgetIs('native-select'))), renderer: NativeSelectControl },
  { tester: rankWith(3, and(control, isEnumArray)), renderer: MultiControl },
  { tester: rankWith(6, and(control, isEnumArray, or(widgetIs('checkboxes'), widgetIs('multiselect')))), renderer: MultiControl },
].map((r) => ({ ...r, renderer: withJsonFormsControlProps(r.renderer) as React.ComponentType<ControlProps> }))
