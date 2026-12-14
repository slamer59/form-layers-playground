// Written for this playground: row layout + discriminated union (country select) in JSON Forms.
import '@/schema-form/test-utils'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import spec from '../../../../fixtures/address.acme.json'
import { JsonFormsRenderer } from './JsonFormsRenderer'

let last: Record<string, unknown> = {}
function Harness({
  uischema = spec.uischema,
  initialValue = {},
}: {
  uischema?: unknown
  initialValue?: Record<string, unknown>
} = {}) {
  const [value, setValue] = useState<Record<string, unknown>>(initialValue)
  return (
    <JsonFormsRenderer
      schema={spec.schema}
      uischema={uischema as never}
      value={value}
      onChange={(v) => {
        last = v
        setValue(v)
      }}
    />
  )
}

type Json = Record<string, unknown>

/** Fixture uischema with a help text on the nested CEDEX Control (the committed fixture has none). */
function uischemaWithCedexHelp(): Json {
  const ui = structuredClone(spec.uischema) as Json
  const visit = (node: Json) => {
    if (node.type === 'Control' && node.scope === '#/properties/address') {
      const options = (node.options ?? {}) as Json
      const detail = (options.detail ?? {}) as Json
      for (const el of (detail.elements ?? []) as Json[]) {
        if (el.scope === '#/properties/address/properties/cedex') {
          el.options = { ...((el.options ?? {}) as Json), help: 'Business mail routing code' }
        }
      }
      return
    }
    for (const el of (node.elements ?? []) as Json[]) visit(el)
  }
  visit(ui)
  return ui
}

async function chooseCountry(user: UserEvent, name: string) {
  await user.click(screen.getByRole('combobox', { name: 'Country' }))
  await user.click(await screen.findByRole('option', { name }))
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

  it('shows the nested CEDEX label/help when the SHOW rule becomes true', async () => {
    const user = userEvent.setup()
    render(<Harness uischema={uischemaWithCedexHelp()} />)
    expect(screen.queryByLabelText(/CEDEX code/)).toBeNull()
    await chooseCountry(user, 'France')
    await user.click(await screen.findByRole('checkbox', { name: /Business address/ }))
    await screen.findByLabelText(/CEDEX code/)
    expect(screen.getByText('Business mail routing code')).toBeInTheDocument()
  })

  it('hides the nested CEDEX field when the SHOW rule becomes false again', async () => {
    const user = userEvent.setup()
    render(
      <Harness
        uischema={uischemaWithCedexHelp()}
        initialValue={{ address: { country: 'FR', has_cedex: true } }}
      />,
    )
    expect(await screen.findByLabelText(/CEDEX code/)).toBeInTheDocument()
    const checkbox = screen.getByRole('checkbox', { name: /Business address/ })
    expect(checkbox).toHaveAttribute('aria-checked', 'true')
    await user.click(checkbox)
    await waitFor(() => expect(screen.queryByLabelText(/CEDEX code/)).toBeNull())
    expect(screen.queryByText('Business mail routing code')).toBeNull()
  })

  it('applies nested detail labels for the US and JP branches', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await chooseCountry(user, 'United States')
    await user.click(await screen.findByRole('checkbox', { name: /Apartment or suite/ }))
    expect(await screen.findByLabelText(/Apartment or unit/)).toBeInTheDocument()
    await chooseCountry(user, 'Japan')
    await waitFor(() => expect(screen.queryByLabelText(/Apartment or unit/)).toBeNull())
    await user.click(await screen.findByRole('checkbox', { name: /Building or apartment block/ }))
    expect(await screen.findByLabelText(/Building name/)).toBeInTheDocument()
  })

  it('ship_to_other reveals the billing address union', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    expect(screen.getAllByRole('combobox', { name: 'Country' })).toHaveLength(1)
    await user.click(screen.getByRole('checkbox', { name: /Ship to a different address/ }))
    await waitFor(() => expect(screen.getByText('Billing address')).toBeInTheDocument())
    expect(screen.getAllByRole('combobox', { name: 'Country' })).toHaveLength(2)
  })

  it('wraps the union and its branch in a field section, leaving the root unwrapped', async () => {
    const user = userEvent.setup()
    const { container } = render(<Harness />)
    expect(screen.getByLabelText(/^Name/).closest('fieldset[data-slot="field-section"]')).toBeNull()
    expect(container.querySelector('fieldset[data-slot="field-section"]')).not.toBeNull()
    await chooseCountry(user, 'France')
    const section = container.querySelector('fieldset[data-slot="field-section"]') as HTMLElement
    expect(section.querySelector('legend')?.textContent).toBe('France')
    expect(within(section).getByRole('combobox', { name: 'Country' })).toBeInTheDocument()
    expect(within(section).getByTestId('jf-union-address')).toBeInTheDocument()
    expect(within(section).getByLabelText(/Postal code/)).toBeInTheDocument()
    await chooseCountry(user, 'United States')
    await waitFor(() => expect(section.querySelector('legend')?.textContent).toBe('United States'))
    expect(within(section).getByLabelText(/ZIP/)).toBeInTheDocument()
  })

  it('omits a nested detail Control with options.hidden', async () => {
    const user = userEvent.setup()
    const ui = structuredClone(spec.uischema) as Json
    for (const el of (ui.elements ?? []) as Json[]) {
      const address = ((el.elements ?? []) as Json[]).find((c) => c.scope === '#/properties/address')
      if (!address) continue
      const options = (address.options ?? {}) as Json
      const detail = (options.detail ?? {}) as Json
      ;(detail.elements as Json[]).push({
        type: 'Control',
        scope: '#/properties/address/properties/city',
        options: { hidden: true },
      })
    }
    render(<Harness uischema={ui} />)
    await chooseCountry(user, 'France')
    expect(await screen.findByLabelText(/Postal code/)).toBeInTheDocument()
    expect(screen.queryByLabelText(/City/)).toBeNull()
  })
})
