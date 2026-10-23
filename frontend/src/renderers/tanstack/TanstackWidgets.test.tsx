// Widget-registry coverage for the TanStack renderer: every new widget renders and emits its value type.
import '@/schema-form/test-utils'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import type { JsonSchema } from '@/schema-form/types/json-schema'
import { TanstackFormRenderer } from './TanstackFormRenderer'

type Values = Record<string, unknown>

const schema: JsonSchema = {
  type: 'object',
  properties: {
    code: { type: 'string', title: 'Verification code' },
    site: { type: 'string', title: 'Site' },
    active: { type: 'boolean', title: 'Active' },
    color: { type: 'string', title: 'Color', enum: ['red', 'green', 'blue'] },
    plan: { type: 'string', title: 'Plan', enum: ['basic', 'pro'] },
    region: { type: 'string', title: 'Region', enum: ['eu', 'us'] },
    birth: { type: 'string', title: 'Birthday', format: 'date' },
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
    control('code', 'input-otp'),
    control('site', 'input-group'),
    control('active', 'toggle'),
    control('color', 'toggle-group'),
    control('plan', 'combobox'),
    control('region', 'native-select'),
    control('birth', 'date'),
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
    <TanstackFormRenderer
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

describe('TanStack widget registry', () => {
  it('searchable combobox filters options and emits the selected enum value', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness onValue={(v) => (last = v)} />)

    await user.click(screen.getByRole('combobox', { name: 'Plan' }))
    const search = screen.getByPlaceholderText('Select...')
    await user.type(search, 'pro')
    await waitFor(() => expect(screen.queryByRole('option', { name: 'basic' })).toBeNull())
    await user.click(screen.getByRole('option', { name: 'pro' }))

    await waitFor(() => expect(last.plan).toBe('pro'))
    expect(screen.queryByRole('option', { name: 'pro' })).toBeNull()
  })

  it('date picker emits an ISO date picked from the calendar', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness initial={{ birth: '2025-01-15' }} onValue={(v) => (last = v)} />)

    await user.click(screen.getByRole('button', { name: 'Birthday' }))
    await user.click(
      screen.getByRole('button', { name: /January 20th, 2025/ }),
    )

    await waitFor(() => expect(last.birth).toBe('2025-01-20'))
  })

  it('input OTP emits the typed code as a string', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness onValue={(v) => (last = v)} />)

    const first = document.querySelector<HTMLInputElement>('[data-length="6"]')
    if (!first) throw new Error('OTP slot not rendered')
    await user.click(first)
    await user.paste('123456')

    await waitFor(() => expect(last.code).toBe('123456'))
    expect(screen.getAllByLabelText(/Character \d of 6/)).toHaveLength(5)
  })

  it('toggle emits a boolean', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness onValue={(v) => (last = v)} />)

    const toggle = screen.getByRole('button', { name: 'Active' })
    await user.click(toggle)

    await waitFor(() => expect(last.active).toBe(true))
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
  })

  it('toggle group emits the single selected enum value', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness onValue={(v) => (last = v)} />)

    await user.click(screen.getByRole('button', { name: 'green' }))

    await waitFor(() => expect(last.color).toBe('green'))
    expect(screen.getByRole('button', { name: 'green' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('native select emits the chosen enum value', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness onValue={(v) => (last = v)} />)

    await user.selectOptions(screen.getByLabelText('Region'), 'us')

    await waitFor(() => expect(last.region).toBe('us'))
  })

  it('input group keeps its prefix and emits a string', async () => {
    const user = userEvent.setup()
    let last: Values = {}
    render(<Harness onValue={(v) => (last = v)} />)

    expect(screen.getByText('https://')).toBeTruthy()
    await user.type(screen.getByLabelText('Site'), 'example.com')

    await waitFor(() => expect(last.site).toBe('example.com'))
  })
})
