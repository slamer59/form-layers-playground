import type { ControlProps } from '@jsonforms/core'
import type { ReactNode } from 'react'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'

export type Opts = { widget?: string; help?: string; placeholder?: string; [k: string]: unknown }

export function getOpts(p: ControlProps): Opts {
  return (p.uischema.options ?? {}) as Opts
}

/** Our contract puts `help` either on the Control or in options. */
export function getHelp(p: ControlProps): string | undefined {
  return (p.uischema as { help?: string }).help ?? getOpts(p).help ?? p.description
}

/** Shared chrome: honours the SHOW rule (`visible`), label, help, error. */
export function ControlShell({
  p,
  children,
  inlineLabel,
}: {
  p: ControlProps
  children: ReactNode
  inlineLabel?: boolean
}) {
  if (!p.visible) return null
  const invalid = !!p.errors
  return (
    <Field
      data-testid={`jf-${p.path}`}
      data-invalid={invalid || undefined}
      orientation={inlineLabel ? 'horizontal' : 'vertical'}
    >
      {inlineLabel ? (
        <>
          {children}
          <FieldLabel htmlFor={p.id}>{p.label}</FieldLabel>
        </>
      ) : (
        <>
          <FieldLabel htmlFor={p.id}>
            {p.label}
            {p.required ? ' *' : ''}
          </FieldLabel>
          {children}
        </>
      )}
      {getHelp(p) && <FieldDescription>{getHelp(p)}</FieldDescription>}
      {invalid && <FieldError>{p.errors}</FieldError>}
    </Field>
  )
}
