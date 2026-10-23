// Written for this playground: row layout template + oneOf branches in RJSF.
import '@/schema-form/test-utils'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import acme from '../../../../fixtures/address.acme.json'
import registration from '../../../../fixtures/registration.acme.json'
import { RjsfRenderer } from './RjsfRenderer'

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
