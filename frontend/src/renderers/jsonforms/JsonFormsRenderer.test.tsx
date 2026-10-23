import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { JsonFormsRenderer } from './JsonFormsRenderer'

type Spec = { schema: Record<string, unknown>; uischema: Record<string, unknown>; rjsf?: never }
const mods = import.meta.glob('../../../../fixtures/registration.*.json', { eager: true, import: 'default' }) as Record<string, Spec>
const spec = (c: string) => Object.entries(mods).find(([k]) => k.includes(`registration.${c}.`))![1]

function Harness({ client, onValue }: { client: string; onValue?: (v: Record<string, unknown>) => void }) {
  const s = spec(client)
  const [value, setValue] = useState<Record<string, unknown>>({})
  return (
    <JsonFormsRenderer
      schema={s.schema}
      uischema={s.uischema}
      rjsf={s.rjsf}
      value={value}
      onChange={(v) => {
        setValue(v)
        onValue?.(v)
      }}
      errors={[]}
    />
  )
}

afterEach(cleanup)

describe('JsonFormsRenderer registration', () => {
  it('acme: custom label, slider, no comment, allergies hidden until ticked', async () => {
    const user = userEvent.setup()
    render(<Harness client="acme" />)
    expect(await screen.findByText(/Work email/)).toBeTruthy()
    // base-ui sliders stay visibility:hidden in jsdom, so query the slot rather than role=slider
    expect(document.querySelector('[data-slot="slider"]')).toBeTruthy()
    expect(screen.queryByText(/Comment/)).toBeNull()
    expect(screen.queryByText(/Which ones/)).toBeNull()
    const box = () => screen.getByRole('checkbox', { name: /I have allergies/ })
    await user.click(box())
    // the controlled checkbox must reflect the first click before the second lands,
    // otherwise both clicks emit the same next state and the SHOW rule never flips
    await waitFor(() => expect(box().getAttribute('aria-checked')).toBe('true'))
    await waitFor(() => expect(screen.getByText(/Which ones/)).toBeTruthy())
    await user.click(box())
    await waitFor(() => expect(box().getAttribute('aria-checked')).toBe('false'))
    await waitFor(() => expect(screen.queryByText(/Which ones/)).toBeNull())
  })

  it('globex: comment present, no slider, plain email label', async () => {
    render(<Harness client="globex" />)
    expect(await screen.findByText(/Comment/)).toBeTruthy()
    expect(document.querySelector('[data-slot="slider"]')).toBeNull()
    expect(screen.queryByText(/Work email/)).toBeNull()
  })

  it('typing propagates through onChange', async () => {
    const user = userEvent.setup()
    let last: Record<string, unknown> = {}
    render(<Harness client="acme" onValue={(v) => (last = v)} />)
    await user.type(await screen.findByLabelText(/^Name/), 'Ada')
    await waitFor(() => expect(last.name).toBe('Ada'))
  })
})
