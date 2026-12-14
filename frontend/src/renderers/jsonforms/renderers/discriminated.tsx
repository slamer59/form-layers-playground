// Discriminated union (oneOf + discriminator) as ONE select plus the form of the selected branch.
// Written for this playground. The branch's layout comes from its own `x-ui.layout` (Layer-0 hint
// on the Pydantic model), turned into a nested uischema here.
import { rankWith, Resolve, schemaMatches, uiTypeIs, and, type ControlProps, type JsonSchema, type RankedTester } from '@jsonforms/core'
import { JsonFormsDispatch, useJsonForms, withJsonFormsControlProps } from '@jsonforms/react'
import { Fragment, useMemo } from 'react'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { FieldSection } from '@/schema-form/field-section'
import { readLayout, readSpan } from '@/schema-form/layout-grid'
import { ControlShell } from '../cells/ControlShell'

type Schema = JsonSchema & Record<string, unknown>
type Branch = { tag: string; label: string; schema: Schema }
type Json = Record<string, unknown>

const isDiscriminated = (s: JsonSchema) =>
  Array.isArray(s.oneOf) && typeof (s as { discriminator?: { propertyName?: unknown } }).discriminator?.propertyName === 'string'

/** Leaf property name of a Control scope: `#/properties/address/properties/cedex` -> `cedex`. */
const leafOf = (scope: unknown) =>
  typeof scope === 'string'
    ? scope.split('/').filter((p) => p !== '#' && p !== 'properties').pop()
    : undefined

/** Controls of the server's `options.detail` layout, nested layouts flattened. */
function detailControls(layout: unknown): Json[] {
  if (!layout || typeof layout !== 'object') return []
  const node = layout as Json
  if (node.type === 'Control') return [node]
  const elements = Array.isArray(node.elements) ? (node.elements as Json[]) : []
  return elements.flatMap(detailControls)
}

/**
 * Detail scopes are absolute for the whole form; the branch is dispatched at the union's own path,
 * so conditions on the parent object become `#` and descendants lose the parent prefix.
 */
function relativizeScope(scope: unknown, parentScope: unknown): unknown {
  if (typeof scope !== 'string' || typeof parentScope !== 'string') return scope
  if (scope === parentScope) return '#'
  if (scope.startsWith(`${parentScope}/`)) return `#${scope.slice(parentScope.length)}`
  return scope
}

function findControl(elements: Json[], leaf: string): Json | undefined {
  for (const el of elements) {
    if (el.type === 'Control' && leafOf(el.scope) === leaf) return el
    if (Array.isArray(el.elements)) {
      const nested = findControl(el.elements as Json[], leaf)
      if (nested) return nested
    }
  }
  return undefined
}

function removeControl(elements: Json[], leaf: string): Json[] {
  return elements
    .filter((el) => !(el.type === 'Control' && leafOf(el.scope) === leaf))
    .map((el) =>
      Array.isArray(el.elements) ? { ...el, elements: removeControl(el.elements as Json[], leaf) } : el,
    )
}

/** Overlay the server's nested Controls (labels, help, widgets, rules, hidden) onto the branch. */
function mergeDetail(ui: Json, detail: unknown, parentScope: unknown): Json {
  const elements = (ui.elements ?? []) as Json[]
  for (const el of detailControls(detail)) {
    const leaf = leafOf(el.scope)
    if (!leaf) continue
    const options = (el.options ?? {}) as Json
    if (options.hidden === true) {
      ui.elements = removeControl(elements, leaf)
      continue
    }
    const target = findControl(elements, leaf)
    if (!target) continue
    if (typeof el.label === 'string') target.label = el.label
    const next = { ...((target.options ?? {}) as Json) }
    for (const key of ['help', 'placeholder', 'widget']) {
      if (typeof options[key] === 'string') next[key] = options[key]
    }
    target.options = next
    if (el.rule && typeof el.rule === 'object') {
      const rule = el.rule as { condition?: Json }
      target.rule = {
        ...rule,
        condition: { ...(rule.condition ?? {}), scope: relativizeScope(rule.condition?.scope, parentScope) },
      }
    }
  }
  return ui
}

/** The single non-null member of an Optional[...] property (JSON Forms has no anyOf renderer). */
function nullableMember(prop: Schema, root: JsonSchema): Schema | undefined {
  if (prop.discriminator) return undefined
  const union = Array.isArray(prop.anyOf) ? prop.anyOf : Array.isArray(prop.oneOf) ? prop.oneOf : undefined;
  if (!union) return undefined;
  const nonNull = union.filter((member) => member.type !== "null");
  if (nonNull.length !== 1 || nonNull.length === union.length) return undefined;
  const member = nonNull[0] as Schema;
  return typeof member.$ref === "string"
    ? (Resolve.schema(root, member.$ref, root) as Schema)
    : member;
}

/** Display branch schema: detail-targeted Optional properties are flattened to their non-null member. */
function withDetailProperties(branch: Schema, detail: unknown, root: JsonSchema): Schema {
  const controls = detailControls(detail);
  if (controls.length === 0 || !branch.properties) return branch;
  const properties = { ...branch.properties } as Record<string, Schema>;
  let changed = false;
  for (const el of controls) {
    const leaf = leafOf(el.scope);
    if (!leaf) continue;
    const prop = properties[leaf] as Schema | undefined;
    if (!prop) continue;
    const member = nullableMember(prop, root);
    if (!member) continue;
    const merged: Schema = { ...member };
    for (const key of ["title", "description", "default", "x-ui", "x-placeholder", "x-widget"]) {
      if (merged[key] === undefined && prop[key] !== undefined) merged[key] = prop[key];
    }
    properties[leaf] = merged;
    changed = true;
  }
  return (changed ? { ...branch, properties } : branch) as Schema;
}

function branchesOf(schema: Schema, root: JsonSchema): { propertyName: string; branches: Branch[] } {
  const { propertyName, mapping } = schema.discriminator as { propertyName: string; mapping?: Record<string, string> }
  const branches = (schema.oneOf as Schema[]).map((member, i) => {
    const resolved = (member.$ref ? Resolve.schema(root, member.$ref, root) : member) as unknown as Schema
    const tagProp = (resolved.properties?.[propertyName] ?? {}) as { const?: unknown }
    const fromMap = Object.entries(mapping ?? {}).find(([, ref]) => ref === member.$ref)?.[0]
    const tag = String(tagProp.const ?? fromMap ?? i)
    return { tag, label: resolved.title ?? tag, schema: resolved }
  })
  return { propertyName, branches }
}

/** `options.detail` of a Control uischema element (nested Controls for its union). */
function controlDetail(ui: unknown): unknown {
  if (!ui || typeof ui !== 'object' || !('options' in ui)) return undefined
  const { options } = ui
  return options && typeof options === 'object' && 'detail' in options ? options.detail : undefined
}

function controlScope(ui: unknown): string | undefined {
  if (!ui || typeof ui !== 'object' || !('scope' in ui)) return undefined
  return typeof ui.scope === 'string' ? ui.scope : undefined
}

/** Controls of a branch (without the tag), grouped in HorizontalLayouts per its x-ui.layout. */
export function branchUischema(
  branch: Schema,
  tagField: string,
  detail?: unknown,
  parentScope?: string,
): Record<string, unknown> {
  const props = (branch.properties ?? {}) as Record<string, Schema>
  const control = (key: string) => {
    const hints = (props[key]['x-ui'] ?? {}) as { widget?: string; placeholder?: string }
    const options: Record<string, unknown> = {}
    if (hints.widget) options.widget = hints.widget
    if (hints.placeholder) options.placeholder = hints.placeholder
    return { type: 'Control', scope: `#/properties/${key}`, options }
  }
  const keys = Object.keys(props).filter((k) => k !== tagField)
  const rows = readLayout(branch as never) ?? []
  const rowOf = new Map<string, number>()
  rows.forEach((row, i) => row.fields.forEach((f) => keys.includes(f) && !rowOf.has(f) && rowOf.set(f, i)))
  const done = new Set<number>()
  const elements = keys.flatMap((key): unknown[] => {
    const i = rowOf.get(key)
    if (i === undefined) return [control(key)]
    if (done.has(i)) return []
    done.add(i)
    const fields = rows[i].fields.filter((f) => rowOf.get(f) === i)
    return [{
      type: 'HorizontalLayout',
      elements: fields.map(control),
      options: { columns: rows[i].columns, spans: fields.map((f) => Math.min(readSpan(props[f] as never), rows[i].columns)) },
    }]
  })
  return mergeDetail({ type: 'VerticalLayout', elements }, detail, parentScope)
}

function DiscriminatedUnion(p: ControlProps) {
  const ctx = useJsonForms()
  const { propertyName, branches } = useMemo(() => branchesOf(p.schema as Schema, p.rootSchema), [p.schema, p.rootSchema])
  const data = (p.data ?? {}) as Record<string, unknown>
  const selected = branches.find((b) => b.tag === String(data[propertyName]))
  const detail = controlDetail(p.uischema)
  const parentScope = controlScope(p.uischema)
  const preview = (p.uischema.options as Json | undefined)?.previewBranches === true
  const ui = useMemo(
    () => (selected ? branchUischema(selected.schema, propertyName, detail, parentScope) : undefined),
    [selected, propertyName, detail, parentScope],
  )
  const branchSchema = useMemo(
    () => (selected ? withDetailProperties(selected.schema, detail, p.rootSchema) : undefined),
    [selected, detail, p.rootSchema],
  )
  if (preview) {
    // Edit mode: one real section per branch, in oneOf order, no selector.
    return (
      <ControlShell p={p}>
        <div className="flex flex-col" data-testid={`jf-union-preview-${p.path}`}>
          {branches.map((branch, index) => (
            <Fragment key={branch.tag}>
              {index > 0 && <Separator className="my-3" />}
              <FieldSection title={branch.label} className="bg-muted/40">
                <JsonFormsDispatch
                  uischema={branchUischema(branch.schema, propertyName, detail, parentScope) as never}
                  schema={withDetailProperties(branch.schema, detail, p.rootSchema)}
                  path={p.path}
                  renderers={ctx.renderers}
                  cells={ctx.cells}
                  enabled={p.enabled}
                />
              </FieldSection>
            </Fragment>
          ))}
        </div>
      </ControlShell>
    )
  }
  const tagTitle = (branches[0]?.schema.properties?.[propertyName] as { title?: string } | undefined)?.title ?? propertyName
  const labels = Object.fromEntries(branches.map((b) => [b.tag, b.label]))
  return (
    <ControlShell p={p}>
      <FieldSection title={selected?.label ?? tagTitle}>
        <div className="flex flex-col gap-4" data-testid={`jf-union-${p.path}`}>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${p.id}-tag`}>{tagTitle}</Label>
            <Select
              value={selected?.tag ?? null}
              onValueChange={(tag) => tag && p.handleChange(p.path, { [propertyName]: tag })}
            >
              <SelectTrigger id={`${p.id}-tag`} className="w-full" aria-label={tagTitle}>
                <SelectValue>
                  {(tag: string | null) =>
                    tag ? (labels[tag] ?? tag) : <span className="text-muted-foreground">{`Choose a ${tagTitle.toLowerCase()}`}</span>
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {branches.map((b) => (
                  <SelectItem key={b.tag} value={b.tag}>
                    {b.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {selected && ui && (
            <JsonFormsDispatch
              key={selected.tag}
              uischema={ui as never}
              schema={branchSchema}
              path={p.path}
              renderers={ctx.renderers}
              cells={ctx.cells}
              enabled={p.enabled}
            />
          )}
        </div>
      </FieldSection>
    </ControlShell>
  )
}

export const discriminatedRenderer: { tester: RankedTester; renderer: React.ComponentType<ControlProps> } = {
  tester: rankWith(10, and(uiTypeIs('Control'), schemaMatches(isDiscriminated))),
  renderer: withJsonFormsControlProps(DiscriminatedUnion) as React.ComponentType<ControlProps>,
}
