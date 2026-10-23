// ObjectFieldTemplate that lays properties out in rows/columns. Written for this playground.
// Layout source, first match wins:
//   uiSchema["ui:layout"]  = [{columns, fields, spans}]   (server to_rjsf, top-level form)
//   schema["x-ui"].layout  = [{columns, fields}] + properties[k]["x-ui"].span  (Layer-0 model hint,
//                            used inside oneOf branches where the uiSchema can't differ per branch)
// Without a layout it is the stock shadcn template. Rows collapse to one column under 561px.
import type { ObjectFieldTemplateProps } from '@rjsf/utils'
import { Templates } from '@rjsf/shadcn'
import { Fragment, type ReactElement } from 'react'
import { Separator } from '@/components/ui/separator'
import { FieldSection } from '@/schema-form/field-section'
import { isDiscriminatedUnion } from '@/schema-form/utilities/discriminator'
import { GridCell, GridRow, readLayout, readSpan } from '@/schema-form/layout-grid'
import type { SchemaObject } from '@/schema-form/types/json-schema'

type Row = { columns: number; fields: string[]; spans?: number[] }

function rowsOf(props: ObjectFieldTemplateProps): Row[] | undefined {
  const fromUi = props.uiSchema?.['ui:layout'] as Row[] | undefined
  if (Array.isArray(fromUi) && fromUi.length) return fromUi
  return readLayout(props.schema as SchemaObject)
}

export function RowObjectFieldTemplate(props: ObjectFieldTemplateProps) {
  const Default = Templates.ObjectFieldTemplate as (p: ObjectFieldTemplateProps) => ReactElement
  const rows = rowsOf(props)
  const schemaProps = (props.schema.properties ?? {}) as Record<string, SchemaObject>
  // Every nested object (including a oneOf branch) reads as its own section; the root form does not.
  const isRoot = props.fieldPathId?.$id === 'root'
  const sectionTitle = props.title || (props.schema as SchemaObject).title
  // a discriminated union (country selector + branch) reads as its own section
  const contentOf = (name: string, content: ReactElement | null) =>
    isDiscriminatedUnion(schemaProps[name] ?? {}) ? (
      <Fragment>
        <Separator className="my-2" />
        {content}
      </Fragment>
    ) : (
      content
    )
  if (!rows) {
    const content = <Default {...props} properties={props.properties.map((p) => ({ ...p, content: contentOf(p.name, p.content) as ReactElement }))} />
    return isRoot ? content : <FieldSection title={sectionTitle}>{content}</FieldSection>
  }
  // a oneOf branch repeats the union field's title right under the selector: drop it
  const branch = !props.uiSchema?.['ui:layout']

  const byName = new Map(props.properties.map((p) => [p.name, p]))
  const rowOf = new Map<string, number>()
  rows.forEach((r, i) => r.fields.forEach((f) => byName.has(f) && !rowOf.has(f) && rowOf.set(f, i)))
  const done = new Set<number>()
  const properties = props.properties.flatMap((p) => {
    const i = rowOf.get(p.name)
    if (i === undefined) return [{ ...p, content: contentOf(p.name, p.content) as ReactElement }]
    if (done.has(i)) return []
    done.add(i)
    const row = rows[i]
    const fields = row.fields.filter((f) => rowOf.get(f) === i)
    const content = (
      <GridRow columns={row.columns}>
        {fields.map((f) => {
          const span = row.spans?.[row.fields.indexOf(f)] ?? readSpan(schemaProps[f])
          return (
            <GridCell key={f} span={Math.min(span, row.columns)}>
              {contentOf(f, byName.get(f)?.content ?? null)}
            </GridCell>
          )
        })}
      </GridRow>
    )
    return [{ ...p, name: `row-${i}`, content, hidden: false }]
  })
  const content = <Default {...props} title={branch ? '' : props.title} properties={properties} />
  return isRoot ? content : <FieldSection title={sectionTitle}>{content}</FieldSection>
}
