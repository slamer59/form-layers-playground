// Widget-registry coverage for the RJSF renderer: the nine custom widget names resolve to our
// shadcn components (no "Unsupported widget" fallback) and emit the right values.
import '@/schema-form/test-utils'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { RjsfRenderer } from './RjsfRenderer'

type Values = Record<string, unknown>

const baseSchema = {
  type: 'object',
  properties: {
    notify: { type: 'boolean', title: 'Notify' },
    tags: {
      type: 'array',
      title: 'Tags',
      uniqueItems: true,
      items: { type: 'string', enum: ['a', 'b', 'c'] },
    },
    color: { type: 'string', title: 'Color', enum: ['red', 'green', 'blue'] },
    day: { type: 'string', title: 'Day', format: 'date' },
    code: { type: 'string', title: 'Code' },
    site: { type: 'string', title: 'Site' },
    enabled: { type: 'boolean', title: 'Enabled' },
    mode: { type: 'string', title: 'Mode', enum: ['x', 'y'] },
    region: { type: 'string', title: 'Region', enum: ['eu', 'us'] },
  },
}

const allWidgetsUiSchema = {
  notify: { 'ui:widget': 'switch' },
  tags: { 'ui:widget': 'multiselect' },
  color: { 'ui:widget': 'combobox' },
  day: { 'ui:widget': 'date' },
  code: { 'ui:widget': 'inputOtp' },
  site: { 'ui:widget': 'inputGroup' },
  enabled: { 'ui:widget': 'toggle' },
  mode: { 'ui:widget': 'toggleGroup' },
  region: { 'ui:widget': 'nativeSelect' },
  'ui:order': [
    'notify',
    'tags',
    'color',
    'day',
    'code',
    'site',
    'enabled',
    'mode',
    'region',
    '*',
  ],
}

function Harness({
  schema = baseSchema,
  uiSchema = allWidgetsUiSchema,
  initial = {},
  onValue,
}: {
  schema?: Record<string, unknown>
  uiSchema?: Record<string, unknown>
  initial?: Values
  onValue?: (value: Values) => void
}) {
  const [value, setValue] = useState<Values>(initial)
  return (
    <RjsfRenderer
      schema={schema}
      uischema={{}}
      rjsf={{ schema, uiSchema }}
      value={value}
      onChange={(next) => {
        setValue(next)
        onValue?.(next)
      }}
      errors={[]}
    />
  )
}

describe('RJSF widget registry', () => {
  it('resolves all nine custom widget names without an unsupported-widget error', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<Harness />)

    expect(screen.getByRole('switch', { name: 'Notify' })).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: 'a' })).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Color' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Day' })).toBeTruthy()
    expect(document.querySelector('[data-length="6"]')).toBeTruthy()
    expect(screen.getByText('https://')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Enabled' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'x' })).toBeTruthy()
    expect(screen.getByLabelText('Region')).toBeTruthy()

    const messages = spy.mock.calls.map((call) => String(call[0]))
    expect(messages.some((m) => /Unsupported widget/i.test(m))).toBe(false)
    spy.mockRestore()
  })

  it('switch is a real switch and toggles', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness onValue={(v) => (last = v)} />)

    const toggle = screen.getByRole('switch', { name: 'Notify' })
    await user.click(toggle)

    await waitFor(() => expect(last.notify).toBe(true))
    expect(toggle).toHaveAttribute('aria-checked', 'true')
  })

  it('multi-select checks two options and emits both', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness onValue={(v) => (last = v)} />)

    await user.click(screen.getByRole('checkbox', { name: 'a' }))
    await user.click(screen.getByRole('checkbox', { name: 'c' }))

    await waitFor(() => expect(last.tags).toEqual(['a', 'c']))
  })

  it('combobox opens, searches and selects', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness onValue={(v) => (last = v)} />)

    await user.click(screen.getByRole('combobox', { name: 'Color' }))
    await user.type(screen.getByPlaceholderText('Select...'), 'gre')
    await waitFor(() => expect(screen.queryByRole('option', { name: 'red' })).toBeNull())
    await user.click(screen.getByRole('option', { name: 'green' }))

    await waitFor(() => expect(last.color).toBe('green'))
  })

  it('date picker sets an ISO date', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness initial={{ day: '2025-01-15' }} onValue={(v) => (last = v)} />)

    await user.click(screen.getByRole('button', { name: 'Day' }))
    await user.click(screen.getByRole('button', { name: /January 20th, 2025/ }))

    await waitFor(() => expect(last.day).toBe('2025-01-20'))
  })

  it('toggle and toggle group emit booleans and enum values', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness onValue={(v) => (last = v)} />)

    await user.click(screen.getByRole('button', { name: 'Enabled' }))
    await waitFor(() => expect(last.enabled).toBe(true))

    await user.click(screen.getByRole('button', { name: 'y' }))
    await waitFor(() => expect(last.mode).toBe('y'))
  })

  it('input OTP and input group emit strings', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness onValue={(v) => (last = v)} />)

    const first = document.querySelector<HTMLInputElement>('[data-length="6"]')
    if (!first) throw new Error('OTP slot not rendered')
    await user.click(first)
    await user.paste('654321')
    await waitFor(() => expect(last.code).toBe('654321'))

    await user.type(screen.getByLabelText('Site'), 'acme.test')
    await waitFor(() => expect(last.site).toBe('acme.test'))
  })

  it('native select emits the chosen value', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness onValue={(v) => (last = v)} />)

    await user.selectOptions(screen.getByLabelText('Region'), 'us')

    await waitFor(() => expect(last.region).toBe('us'))
  })
})
