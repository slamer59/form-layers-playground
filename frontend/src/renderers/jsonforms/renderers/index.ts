import type { JsonFormsRendererRegistryEntry } from '@jsonforms/core'
import { controlRenderers } from './controls'
import { discriminatedRenderer } from './discriminated'
import { layoutRenderers } from './layouts'

export const shadcnRenderers: JsonFormsRendererRegistryEntry[] = [
  ...layoutRenderers,
  ...controlRenderers,
  discriminatedRenderer,
] as JsonFormsRendererRegistryEntry[]
