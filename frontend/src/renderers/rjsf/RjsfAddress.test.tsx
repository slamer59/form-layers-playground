// Written for this playground: row layout template + oneOf branches in RJSF.
import '@/schema-form/test-utils'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import acme from '../../../../fixtures/address.acme.json'
import registration from '../../../../fixtures/registration.acme.json'
import { RjsfRenderer } from './RjsfRenderer'

function AddressHarness() {
  const [value, setValue] = useState<Record<string, unknown>>({})
  return (
    <RjsfRenderer
      schema={acme.schema}
      uischema={acme.uischema}
      rjsf={acme.rjsf as never}
      value={value}
      onChange={setValue}
    />
  )
}

describe('RJSF row layout', () => {
  it('uses ui:layout rows (columns and spans) for the top-level form', () => {
    render(<RjsfRenderer schema={registration.schema} uischema={registration.uischema} rjsf={registration.rjsf as never} value={{}} onChange={() => {}} />)
    const rows = screen.getAllByTestId('layout-row')
    expect(rows.map((r) => r.getAttribute('data-columns'))).toEqual(['2', '3'])
    expect(rows[0]).toContainElement(screen.getByLabelText(/Work email/))
  })

  it('lays the selected oneOf branch out from its x-ui.layout hint', () => {
    render(<RjsfRenderer schema={acme.schema} uischema={acme.uischema} rjsf={acme.rjsf as never} value={{ address: { country: 'FR' } }} onChange={() => {}} />)
    const postal = screen.getByLabelText(/Postal code/)
    const row = postal.closest('[data-testid=layout-row]') as HTMLElement
    expect(row).toHaveAttribute('data-columns', '2')
    expect(row).toContainElement(screen.getByLabelText(/City/))
    expect(screen.queryByLabelText(/^Country/)).toBeNull()
  })
})

describe('RJSF nested detail (backend _nested preprocessor)', () => {
  /** RJSF's oneOf selector trigger carries no accessible name: address it by its displayed branch. */
  async function selectBranch(user: UserEvent, current: string, next: string, index = 0) {
    await user.click(screen.getAllByRole('button', { name: current })[index])
    await user.click(await screen.findByRole('option', { name: next }))
  }

  it('applies nested titles and SHOW rules from the backend rjsf block (FR CEDEX)', async () => {
    const user = userEvent.setup()
    render(<AddressHarness />)
    expect(screen.queryByText("CEDEX code")).toBeNull()
    await user.click(await screen.findByRole('checkbox', { name: /Business address/ }))
    await waitFor(() => expect(screen.getAllByText(/CEDEX code/).length).toBeGreaterThan(0))
    await user.click(screen.getByRole('checkbox', { name: /Business address/ }))
    await waitFor(() => expect(screen.queryByText("CEDEX code")).toBeNull())
  })

  it('applies nested titles for the US and JP branches', async () => {
    const user = userEvent.setup()
    render(<AddressHarness />)
    await selectBranch(user, 'France', 'United States')
    await user.click(await screen.findByRole('checkbox', { name: /Apartment or suite/ }))
    await waitFor(() => expect(screen.getAllByText(/Apartment or unit/).length).toBeGreaterThan(0))
    await selectBranch(user, 'United States', 'Japan')
    await waitFor(() => expect(screen.queryByText("Apartment or unit")).toBeNull())
    await user.click(await screen.findByRole('checkbox', { name: /Building or apartment block/ }))
    await waitFor(() => expect(screen.getAllByText(/Building name/).length).toBeGreaterThan(0))
  })

  it('ship_to_other reveals the billing address block with its own union', async () => {
    const user = userEvent.setup()
    render(<AddressHarness />)
    expect(screen.getAllByRole('button', { name: 'France' })).toHaveLength(1)
    await user.click(screen.getByRole('checkbox', { name: /Ship to a different address/ }))
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'France' })).toHaveLength(2))
    await selectBranch(user, 'France', 'United States', 1)
    expect(await screen.findByRole('checkbox', { name: /Apartment or suite/ })).toBeInTheDocument()
  })
})

describe('nested object sections', () => {
  async function selectBranch(user: UserEvent, current: string, next: string, index = 0) {
    await user.click(screen.getAllByRole('button', { name: current })[index])
    await user.click(await screen.findByRole('option', { name: next }))
  }

  it('renders the selected branch inside a section and leaves the root unwrapped', async () => {
    const user = userEvent.setup()
    const { container } = render(<AddressHarness />)
    const sections = [
      ...container.querySelectorAll<HTMLElement>('fieldset[data-slot="field-section"]'),
    ]
    const addressSection = sections.find(
      (section) => section.querySelector('legend')?.textContent === 'Delivery address',
    )
    expect(addressSection).toBeTruthy()
    const postalRow = screen.getByLabelText(/Postal code/).closest('[data-testid=layout-row]') as HTMLElement
    expect(within(addressSection as HTMLElement).getByTestId('layout-row')).toBe(postalRow)
    expect(screen.getByLabelText(/^Name/).closest('fieldset[data-slot="field-section"]')).toBeNull()

    await selectBranch(user, 'France', 'United States')
    expect(await screen.findByLabelText(/ZIP/)).toBeInTheDocument()
    expect(within(addressSection as HTMLElement).getByLabelText(/ZIP/)).toBeInTheDocument()
  })
})
