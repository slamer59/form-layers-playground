import { rankWith, uiTypeIs, type LayoutProps, type RankedTester } from '@jsonforms/core'
import { clampColumns, GridCell, GridRow } from '@/schema-form/layout-grid'
import { JsonFormsDispatch, withJsonFormsLayoutProps } from '@jsonforms/react'

function Children({ uischema, schema, path, renderers, cells, enabled }: LayoutProps) {
  const els = (uischema as unknown as { elements: never[] }).elements
  return els.map((el, i) => (
    <JsonFormsDispatch key={i} uischema={el} schema={schema} path={path} renderers={renderers} cells={cells} enabled={enabled} />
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
