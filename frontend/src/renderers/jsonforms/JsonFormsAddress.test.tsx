// Written for this playground: row layout + discriminated union (country select) in JSON Forms.
import '@/schema-form/test-utils'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import spec from '../../../../fixtures/address.acme.json'
import { JsonFormsRenderer } from './JsonFormsRenderer'

let last: Record<string, unknown> = {}
function Harness() {
  const [value, setValue] = useState<Record<string, unknown>>({})
  return (
    <JsonFormsRenderer
      schema={spec.schema}
      uischema={spec.uischema}
      value={value}
      onChange={(v) => {
        last = v
        setValue(v)
      }}
    />
  )
}

describe('JSON Forms address', () => {
  it('lays name and the address block out in one 3-column row (span 1 + 2)', () => {
    render(<Harness />)
    const rows = screen.getAllByTestId('layout-row')
    expect(rows[0]).toHaveAttribute('data-columns', '3')
    expect((rows[0].children[1] as HTMLElement).style.getPropertyValue('--span')).toBe('span 2')
  })

  it('shows only the selected country, with its row layout, and drops the other branch', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    expect(screen.queryByLabelText(/Postal code/)).toBeNull()
    await user.click(screen.getByRole('combobox', { name: 'Country' }))
    await user.click(await screen.findByRole('option', { name: 'France' }))
    const postal = await screen.findByLabelText(/Postal code/)
    const row = postal.closest('[data-testid=layout-row]') as HTMLElement
    expect(within(row).getByLabelText(/City/)).toBeInTheDocument()
    await user.type(postal, '75001')
    await waitFor(() => expect(last.address).toEqual({ country: 'FR', postal_code: '75001' }))
    await user.click(screen.getByRole('combobox', { name: 'Country' }))
    await user.click(await screen.findByRole('option', { name: 'United States' }))
    await waitFor(() => expect(last.address).toEqual({ country: 'US' }))
    expect(screen.queryByLabelText(/Postal code/)).toBeNull()
    expect(screen.getByLabelText(/ZIP/)).toBeInTheDocument()
  })
})
