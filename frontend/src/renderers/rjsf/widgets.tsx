// Custom RJSF widgets for our widget registry (names come from backend/app/forms/exporters.py RJSF_WIDGETS).
// Built on the shadcn components in src/components/ui so RJSF matches the other two renderers.
import type { EnumOptionsType, RegistryWidgetsType, WidgetProps } from '@rjsf/utils'
import { Checkbox } from '@/components/ui/checkbox'
import { Combobox } from '@/components/ui/combobox'
import { DatePicker } from '@/components/ui/date-picker'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '@/components/ui/input-group'
import { InputOTP } from '@/components/ui/input-otp'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import { Toggle } from '@/components/ui/toggle'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

const enumValueMatching = (
  options: EnumOptionsType[],
  key: string,
): EnumOptionsType['value'] => options.find((o) => String(o.value) === key)?.value

const enumKeyOf = (options: EnumOptionsType[], value: unknown): string => {
  const option = options.find((o) => o.value === value)
  return option ? String(option.value) : ''
}

const hasErrors = (rawErrors?: string[]) => (rawErrors?.length ?? 0) > 0

function SwitchWidget({ id, value, disabled, readonly, onChange, onFocus, onBlur, label }: WidgetProps) {
  const checked = value === true
  return (
    <Switch
      id={id}
      checked={checked}
      disabled={disabled || readonly}
      aria-label={label || undefined}
      onFocus={() => onFocus(id, checked)}
      onBlur={() => onBlur(id, checked)}
      onCheckedChange={(next) => onChange(next)}
    />
  )
}

function MultiSelectWidget({ id, value, disabled, readonly, onChange, onFocus, onBlur, label, options }: WidgetProps) {
  const enumOptions = options.enumOptions ?? []
  const current: unknown[] = Array.isArray(value) ? value : []
  const toggle = (option: unknown, on: boolean) => {
    const next = on
      ? [...current.filter((v) => v !== option), option]
      : current.filter((v) => v !== option)
    onChange(next)
  }
  return (
    <div
      id={id}
      role="group"
      aria-label={label || undefined}
      className="flex flex-wrap gap-x-4 gap-y-2"
      onFocus={() => onFocus(id, current)}
      onBlur={() => onBlur(id, current)}
    >
      {enumOptions.map((option, index) => {
        const checked = current.includes(option.value)
        return (
          <div key={String(option.value)} className="flex items-center gap-2">
            <Checkbox
              id={`${id}-${index}`}
              checked={checked}
              disabled={disabled || readonly}
              onCheckedChange={(next) => toggle(option.value, !!next)}
            />
            <Label htmlFor={`${id}-${index}`}>{option.label}</Label>
          </div>
        )
      })}
    </div>
  )
}

function ComboboxWidget(props: WidgetProps) {
  const { id, value, disabled, readonly, onChange, placeholder, label, rawErrors } = props
  const enumOptions = props.options.enumOptions ?? []
  return (
    <Combobox
      id={id}
      value={value}
      options={enumOptions.map((o) => ({ value: o.value, label: o.label }))}
      onChange={(next) => onChange(next)}
      placeholder={placeholder}
      disabled={disabled || readonly}
      ariaLabel={label || undefined}
      invalid={hasErrors(rawErrors)}
    />
  )
}

function DateWidget({ id, value, disabled, readonly, onChange, placeholder, label, rawErrors }: WidgetProps) {
  return (
    <DatePicker
      id={id}
      value={typeof value === 'string' ? value : undefined}
      onChange={(next) => onChange(next)}
      placeholder={placeholder}
      disabled={disabled || readonly}
      ariaLabel={label || undefined}
      invalid={hasErrors(rawErrors)}
    />
  )
}

function InputOtpWidget({ id, value, disabled, readonly, onChange }: WidgetProps) {
  return (
    <InputOTP
      id={id}
      value={typeof value === 'string' ? value : ''}
      onValueChange={(next) => onChange(next || undefined)}
      disabled={disabled || readonly}
    />
  )
}

function InputGroupWidget({ id, value, disabled, readonly, onChange, onFocus, onBlur, placeholder, rawErrors, schema }: WidgetProps) {
  const numeric = schema.type === 'number' || schema.type === 'integer'
  return (
    <InputGroup>
      <InputGroupAddon>
        <InputGroupText>https://</InputGroupText>
      </InputGroupAddon>
      <InputGroupInput
        id={id}
        type={numeric ? 'number' : 'text'}
        value={value ?? ''}
        placeholder={placeholder}
        disabled={disabled || readonly}
        aria-invalid={hasErrors(rawErrors) || undefined}
        onFocus={() => onFocus(id, value)}
        onBlur={() => onBlur(id, value)}
        onChange={(e) =>
          onChange(
            e.target.value === ''
              ? undefined
              : numeric
                ? Number(e.target.value)
                : e.target.value,
          )
        }
      />
    </InputGroup>
  )
}

function ToggleWidget({ id, value, disabled, readonly, onChange, onFocus, onBlur, label }: WidgetProps) {
  const pressed = value === true
  return (
    <Toggle
      id={id}
      type="button"
      variant="outline"
      pressed={pressed}
      disabled={disabled || readonly}
      aria-label={label || undefined}
      onFocus={() => onFocus(id, pressed)}
      onBlur={() => onBlur(id, pressed)}
      onPressedChange={(next) => onChange(next)}
    >
      {pressed ? 'On' : 'Off'}
    </Toggle>
  )
}

function ToggleGroupWidget({ id, value, disabled, readonly, onChange, onFocus, onBlur, label, options }: WidgetProps) {
  const enumOptions = options.enumOptions ?? []
  return (
    <ToggleGroup
      id={id}
      type="single"
      value={enumKeyOf(enumOptions, value)}
      onValueChange={(next) => {
        const key = Array.isArray(next) ? (next[0] ?? '') : next
        onChange(key === '' ? undefined : enumValueMatching(enumOptions, key))
      }}
      disabled={disabled || readonly}
      aria-label={label || undefined}
      onFocus={() => onFocus(id, value)}
      onBlur={() => onBlur(id, value)}
    >
      {enumOptions.map((option) => (
        <ToggleGroupItem key={String(option.value)} value={String(option.value)}>
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

function NativeSelectWidget({ id, value, disabled, readonly, onChange, placeholder, label, rawErrors, options }: WidgetProps) {
  const enumOptions = options.enumOptions ?? []
  return (
    <NativeSelect
      id={id}
      value={enumKeyOf(enumOptions, value)}
      disabled={disabled || readonly}
      aria-label={label || undefined}
      aria-invalid={hasErrors(rawErrors) || undefined}
      onChange={(e) => onChange(enumValueMatching(enumOptions, e.target.value))}
    >
      <option value="">{placeholder ?? 'Select...'}</option>
      {enumOptions.map((option) => (
        <option key={String(option.value)} value={String(option.value)}>
          {option.label}
        </option>
      ))}
    </NativeSelect>
  )
}

export const widgets: RegistryWidgetsType = {
  switch: SwitchWidget,
  multiselect: MultiSelectWidget,
  combobox: ComboboxWidget,
  date: DateWidget,
  inputOtp: InputOtpWidget,
  inputGroup: InputGroupWidget,
  toggle: ToggleWidget,
  toggleGroup: ToggleGroupWidget,
  nativeSelect: NativeSelectWidget,
}
