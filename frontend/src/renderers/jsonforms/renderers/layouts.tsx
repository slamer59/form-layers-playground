import { rankWith, Resolve, uiTypeIs, type LayoutProps, type RankedTester } from '@jsonforms/core'
import { Separator } from '@/components/ui/separator'
import { clampColumns, GridCell, GridRow } from '@/schema-form/layout-grid'
import type { SchemaObject } from '@/schema-form/types/json-schema'
import { isDiscriminatedUnion } from '@/schema-form/utilities/discriminator'
import { JsonFormsDispatch, useJsonForms, withJsonFormsLayoutProps } from '@jsonforms/react'

/** A Control whose schema is a discriminated union starts a new section: a rule separates it. */
function isUnionControl(el: unknown, schema: unknown, rootSchema: unknown): boolean {
  if (!el || typeof el !== 'object' || !('type' in el) || el.type !== 'Control') return false
  if (!('scope' in el) || typeof el.scope !== 'string') return false
  try {
    return isDiscriminatedUnion(Resolve.schema(schema as SchemaObject, el.scope, rootSchema as SchemaObject) as SchemaObject)
  } catch {
    return false
  }
}

function Children({ uischema, schema, path, renderers, cells, enabled }: LayoutProps) {
  const { schema: rootSchema } = useJsonForms()
  const els = (uischema as unknown as { elements: never[] }).elements
  return els.map((el, i) => (
    <div key={i} className="contents">
      {isUnionControl(el, schema, rootSchema) && <Separator className="my-1" />}
      <JsonFormsDispatch uischema={el} schema={schema} path={path} renderers={renderers} cells={cells} enabled={enabled} />
    </div>
  ))
}

const Vertical = (p: LayoutProps) =>
  p.visible ? (
    <div className="flex flex-col gap-5">
      <Children {...p} />
    </div>
  ) : null
/** Row of `options.columns` cells (spans in `options.spans`); one column under 561px. */
const Horizontal = (p: LayoutProps) => {
  if (!p.visible) return null
  const ui = p.uischema as unknown as { elements: never[]; options?: { columns?: number; spans?: number[] } }
  const columns = clampColumns(ui.options?.columns ?? ui.elements.length)
  return (
    <GridRow columns={columns}>
      {ui.elements.map((el, i) => (
        <GridCell key={i} span={Math.min(ui.options?.spans?.[i] ?? 1, columns)}>
          <JsonFormsDispatch uischema={el} schema={p.schema} path={p.path} renderers={p.renderers} cells={p.cells} enabled={p.enabled} />
        </GridCell>
      ))}
    </GridRow>
  )
}
const Group = (p: LayoutProps) =>
  p.visible ? (
    <fieldset className="flex flex-col gap-5 rounded-lg border p-4">
      {p.label && <legend className="px-1 text-sm font-medium">{p.label}</legend>}
      <Children {...p} />
    </fieldset>
  ) : null

export const layoutRenderers: { tester: RankedTester; renderer: React.ComponentType<LayoutProps> }[] = [
  { tester: rankWith(1, uiTypeIs('VerticalLayout')), renderer: withJsonFormsLayoutProps(Vertical) },
  { tester: rankWith(1, uiTypeIs('HorizontalLayout')), renderer: withJsonFormsLayoutProps(Horizontal) },
  { tester: rankWith(1, uiTypeIs('Group')), renderer: withJsonFormsLayoutProps(Group) },
] as never
