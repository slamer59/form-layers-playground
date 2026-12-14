import Form from '@rjsf/shadcn'
import type { ErrorSchema, RJSFSchema, UiSchema } from '@rjsf/utils'
import validator from '@rjsf/validator-ajv8'
import { useMemo, useRef } from 'react'
import { useRjsfA11yRepairs } from '@/lib/rjsfA11y'
import { RowObjectFieldTemplate } from './RowObjectFieldTemplate'
import { deriveRjsf, type RjsfSpec } from './deriveRjsf'
import { BranchesField } from './fields'
import { widgets } from './widgets'

export type FormError = { path: string[]; message: string }

export type RjsfRendererProps = {
  schema: Record<string, unknown>
  uischema: Record<string, unknown>
  /** server-provided RJSF spec; derived client-side from uischema when absent */
  rjsf?: { schema: Record<string, unknown>; uiSchema: Record<string, unknown> }
  value: Record<string, unknown>
  onChange: (value: Record<string, unknown>) => void
  errors?: FormError[]
  onSubmit?: (value: Record<string, unknown>) => void
}

/** [{path, message}] -> RJSF ErrorSchema ({a:{b:{__errors:[..]}}}); root errors under __errors. */
export function toExtraErrors(errors: FormError[]): ErrorSchema | undefined {
  if (!errors.length) return undefined
  const root: Record<string, unknown> = {}
  for (const { path, message } of errors) {
    let node = root
    for (const k of path) node = (node[k] ??= {}) as Record<string, unknown>
    ;((node.__errors ??= []) as string[]).push(message)
  }
  return root as ErrorSchema
}

export function RjsfRenderer({ schema, uischema, rjsf, value, onChange, errors = [], onSubmit }: RjsfRendererProps) {
  const spec: RjsfSpec = useMemo(
    () => (rjsf as RjsfSpec | undefined) ?? deriveRjsf(schema, uischema),
    [rjsf, schema, uischema],
  )
  const extraErrors = useMemo(() => toExtraErrors(errors), [errors])
  // @rjsf/shadcn a11y defects (unnamed slider, dangling aria-controls, h5 title) are repaired at wrapper level
  const box = useRef<HTMLDivElement>(null)
  useRjsfA11yRepairs(box)
  return (
    <div ref={box}>
    <Form
      schema={spec.schema as RJSFSchema}
      uiSchema={spec.uiSchema as UiSchema}
      validator={validator}
      templates={{ ObjectFieldTemplate: RowObjectFieldTemplate }}
      widgets={widgets}
      fields={{ branches: BranchesField }}
      formData={value}
      extraErrors={extraErrors}
      noHtml5Validate
      showErrorList={false}
      onChange={(e) => onChange(e.formData ?? {})}
      onSubmit={(e) => onSubmit?.(e.formData ?? {})}
    >
      {onSubmit ? undefined : <></>}
    </Form>
    </div>
  )
}
