// Widget-registry coverage for the JSON Forms renderer.
import '@/schema-form/test-utils'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { JsonFormsRenderer } from './JsonFormsRenderer'

type Values = Record<string, unknown>

const schema = {
  type: 'object',
  properties: {
    color: { type: 'string', title: 'Color', enum: ['red', 'green', 'blue'] },
    day: { type: 'string', title: 'Day', format: 'date' },
    active: { type: 'boolean', title: 'Active' },
    mode: { type: 'string', title: 'Mode', enum: ['a', 'b', 'c'] },
    region: { type: 'string', title: 'Region', enum: ['eu', 'us'] },
    code: { type: 'string', title: 'Code' },
    site: { type: 'string', title: 'Site' },
  },
}

const control = (name: string, widget: string) => ({
  type: 'Control',
  scope: `#/properties/${name}`,
  options: { widget },
})

const uischema = {
  type: 'VerticalLayout',
  elements: [
    control('color', 'combobox'),
    control('day', 'date'),
    control('active', 'toggle'),
    control('mode', 'toggle-group'),
    control('region', 'native-select'),
    control('code', 'input-otp'),
    control('site', 'input-group'),
  ],
}

function Harness({
  initial = {},
  onValue,
}: {
  initial?: Values
  onValue?: (value: Values) => void
}) {
  const [value, setValue] = useState<Values>(initial)
  return (
    <JsonFormsRenderer
      schema={schema}
      uischema={uischema}
      value={value}
      onChange={(next) => {
        setValue(next)
        onValue?.(next)
      }}
      errors={[]}
    />
  )
}

describe('JSON Forms widget registry', () => {
  it('combobox searches and selects an enum value', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness onValue={(v) => (last = v)} />)

    await user.click(screen.getByRole('combobox', { name: 'Color' }))
    await user.type(screen.getByPlaceholderText('Select...'), 'gre')
    await waitFor(() => expect(screen.queryByRole('option', { name: 'red' })).toBeNull())
    await user.click(screen.getByRole('option', { name: 'green' }))

    await waitFor(() => expect(last.color).toBe('green'))
  })

  it('date picker sets an ISO date from the calendar', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness initial={{ day: '2025-01-15' }} onValue={(v) => (last = v)} />)

    await user.click(screen.getByRole('button', { name: 'Day' }))
    await user.click(screen.getByRole('button', { name: /January 20th, 2025/ }))

    await waitFor(() => expect(last.day).toBe('2025-01-20'))
  })

  it('toggle emits a boolean', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness onValue={(v) => (last = v)} />)

    await user.click(screen.getByRole('button', { name: 'Active' }))

    await waitFor(() => expect(last.active).toBe(true))
  })

  it('toggle group emits one value', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness onValue={(v) => (last = v)} />)

    await user.click(screen.getByRole('button', { name: 'b' }))

    await waitFor(() => expect(last.mode).toBe('b'))
  })

  it('native select emits the chosen value', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness onValue={(v) => (last = v)} />)

    await user.selectOptions(screen.getByLabelText('Region'), 'us')

    await waitFor(() => expect(last.region).toBe('us'))
  })

  it('input OTP emits the code string', async () => {
    let last: Values = {}
    const { container } = render(<Harness onValue={(v) => (last = v)} />)

    const first = container.querySelector<HTMLInputElement>('[data-length="6"]')
    if (!first) throw new Error('OTP slot not rendered')
    fireEvent.change(first, { target: { value: '123456' } })

    await waitFor(() => expect(last.code).toBe('123456'))
  })

  it('input group prefixes the value with https:// and emits a string', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness onValue={(v) => (last = v)} />)

    expect(screen.getByText('https://')).toBeTruthy()
    await user.type(screen.getByLabelText('Site'), 'acme.test')

    await waitFor(() => expect(last.site).toBe('acme.test'))
  })
})
