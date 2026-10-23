import { JsonForms } from '@jsonforms/react'
import type { ErrorObject } from 'ajv'
import { createAjv } from '@jsonforms/core'
import { useMemo } from 'react'
import { withoutDiscriminatorMapping } from '@/schema-form/utilities/ajv'
import { shadcnRenderers } from './renderers'

export type FormError = { path: string[]; message: string }

export type JsonFormsRendererProps = {
  schema: Record<string, unknown>
  uischema: Record<string, unknown>
  /** accepted for prop parity with RjsfRenderer; ignored (JSON Forms uses uischema as-is) */
  rjsf?: unknown
  value: Record<string, unknown>
  onChange: (value: Record<string, unknown>) => void
  errors?: FormError[]
  onSubmit?: (value: Record<string, unknown>) => void
}

// one-of + discriminator: validate only the selected branch
const ajv = createAjv({ discriminator: true })

const toAjv = (errs: FormError[]): ErrorObject[] =>
  errs.map((e) => ({
    instancePath: e.path.length ? '/' + e.path.join('/') : '',
    schemaPath: '',
    keyword: 'server',
    params: {},
    message: e.message,
  }))

export function JsonFormsRenderer({ schema, uischema, value, onChange, errors = [], onSubmit }: JsonFormsRendererProps) {
  const cleanSchema = useMemo(() => withoutDiscriminatorMapping(schema), [schema])
  const additionalErrors = useMemo(() => toAjv(errors), [errors])
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit?.(value)
      }}
    >
      <JsonForms
        schema={cleanSchema as never}
        uischema={uischema as never}
        data={value}
        renderers={shadcnRenderers}
        ajv={ajv}
        additionalErrors={additionalErrors}
        validationMode="ValidateAndShow"
        onChange={({ data }) => {
          // JSON Forms also emits on mount / on external changes: only forward real changes
          if (JSON.stringify(data) !== JSON.stringify(value)) onChange(data)
        }}
      />
      {onSubmit && (
        <button type="submit" className="mt-4 rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">
          Submit
        </button>
      )}
    </form>
  )
}
