// Edit-mode discriminated unions for RJSF: one section per oneOf branch instead of the selector.
// Registered as `fields.branches`; `exporters.to_rjsf(..., show_hidden=True)` sets `ui:field`.
import type { FieldProps, GenericObjectType, RJSFSchema, UiSchema } from '@rjsf/utils'
import { Fragment } from 'react'
import { Separator } from '@/components/ui/separator'

type Json = Record<string, unknown>

const deref = (node: Json, root: Json): Json => {
  let cur = node
  for (let guard = 0; typeof cur.$ref === 'string' && guard < 20; guard++) {
    const name = String(cur.$ref).split('/').pop() ?? ''
    const defs = (root.$defs ?? root.definitions ?? {}) as Json
    const target = defs[name]
    if (!target || typeof target !== 'object') break
    const { $ref: _ref, ...rest } = cur
    cur = { ...(target as Json), ...rest }
  }
  return cur
}

export function BranchesField<T = any, S extends RJSFSchema = RJSFSchema, F extends GenericObjectType = GenericObjectType>(props: FieldProps<T, S, F>) {
  const union = deref(props.schema as Json, props.registry.rootSchema as Json)
  const tag = (union.discriminator as { propertyName?: string } | undefined)?.propertyName ?? ''
  const members = (union.oneOf ?? []) as Json[]
  const { 'ui:field': _field, 'ui:title': _title, ...childUi } = (props.uiSchema ?? {}) as Json
  const SchemaField = props.registry.fields.SchemaField
  return (
    <div
      data-testid={`rjsf-branches-${props.fieldPathId.$id ?? props.name}`}
      className="[&_[data-slot=field-section]]:bg-muted/40"
    >
      {members.map((member, index) => {
        const branch = deref(member, props.registry.rootSchema as Json)
        const properties = { ...((branch.properties ?? {}) as Json) }
        delete properties[tag]
        const required = ((branch.required ?? []) as string[]).filter((name) => name !== tag)
        const branchSchema = { ...branch, properties, required } as unknown as S
        const title = String(branch.title ?? tag ?? index)
        return (
          <Fragment key={title}>
            {index > 0 && <Separator className="my-3" />}
            <SchemaField
              {...props}
              schema={branchSchema}
              uiSchema={childUi as UiSchema<T, S, F>}
              formData={undefined}
              errorSchema={undefined}
              required={false}
              readonly
            />
          </Fragment>
        )
      })}
    </div>
  )
}
