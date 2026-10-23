import { rankWith, uiTypeIs, type LayoutProps, type RankedTester } from '@jsonforms/core'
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
const Horizontal = (p: LayoutProps) =>
  p.visible ? (
    <div className="flex flex-row gap-4 [&>*]:flex-1">
      <Children {...p} />
    </div>
  ) : null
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
