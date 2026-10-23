// Discriminated union (oneOf + discriminator) as ONE select plus the form of the selected branch.
// Written for this playground. The branch's layout comes from its own `x-ui.layout` (Layer-0 hint
// on the Pydantic model), turned into a nested uischema here.
import { rankWith, Resolve, schemaMatches, uiTypeIs, and, type ControlProps, type JsonSchema, type RankedTester } from '@jsonforms/core'
import { JsonFormsDispatch, useJsonForms, withJsonFormsControlProps } from '@jsonforms/react'
import { useMemo } from 'react'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { readLayout, readSpan } from '@/schema-form/layout-grid'
import { ControlShell } from '../cells/ControlShell'

type Schema = JsonSchema & Record<string, unknown>
type Branch = { tag: string; label: string; schema: Schema }

const isDiscriminated = (s: JsonSchema) =>
  Array.isArray(s.oneOf) && typeof (s as { discriminator?: { propertyName?: unknown } }).discriminator?.propertyName === 'string'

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

/** Controls of a branch (without the tag), grouped in HorizontalLayouts per its x-ui.layout. */
export function branchUischema(branch: Schema, tagField: string): Record<string, unknown> {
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
  return { type: 'VerticalLayout', elements }
}

function DiscriminatedUnion(p: ControlProps) {
  const ctx = useJsonForms()
  const { propertyName, branches } = useMemo(() => branchesOf(p.schema as Schema, p.rootSchema), [p.schema, p.rootSchema])
  const data = (p.data ?? {}) as Record<string, unknown>
  const selected = branches.find((b) => b.tag === String(data[propertyName]))
  const ui = useMemo(() => (selected ? branchUischema(selected.schema, propertyName) : undefined), [selected, propertyName])
  const tagTitle = (branches[0]?.schema.properties?.[propertyName] as { title?: string } | undefined)?.title ?? propertyName
  const labels = Object.fromEntries(branches.map((b) => [b.tag, b.label]))
  return (
    <ControlShell p={p}>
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
            schema={selected.schema}
            path={p.path}
            renderers={ctx.renderers}
            cells={ctx.cells}
            enabled={p.enabled}
          />
        )}
      </div>
    </ControlShell>
  )
}

export const discriminatedRenderer: { tester: RankedTester; renderer: React.ComponentType<ControlProps> } = {
  tester: rankWith(10, and(uiTypeIs('Control'), schemaMatches(isDiscriminated))),
  renderer: withJsonFormsControlProps(DiscriminatedUnion) as React.ComponentType<ControlProps>,
}
