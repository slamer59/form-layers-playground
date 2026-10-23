import type { JsonFormsRendererRegistryEntry } from '@jsonforms/core'
import { controlRenderers } from './controls'
import { layoutRenderers } from './layouts'

export const shadcnRenderers: JsonFormsRendererRegistryEntry[] = [
  ...layoutRenderers,
  ...controlRenderers,
] as JsonFormsRendererRegistryEntry[]
