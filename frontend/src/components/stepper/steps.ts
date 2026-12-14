// Pure step logic for the Stepper and StepForm (no React). A step owns top-level property keys of the form schema.
import { arrayMove } from "@dnd-kit/sortable"
import type { FormError } from "@/lib/api"

export type StepStatus = "pending" | "current" | "complete" | "error"
export type Step = { id: string; title: string; description?: string; fields: string[]; disabled?: boolean }

/** Move step `from` to the position of step `to` (arrayMove). Same array back when nothing moves. */
export function moveStep(steps: Step[], from: string, to: string): Step[] {
  const a = steps.findIndex((s) => s.id === from)
  const b = steps.findIndex((s) => s.id === to)
  return a < 0 || b < 0 || a === b ? steps : arrayMove(steps, a, b)
}

/** Id of the nearest enabled step after (dir 1) or before (dir -1) `id`, or null. */
export function neighbourId(steps: Step[], id: string, dir: 1 | -1): string | null {
  const i = steps.findIndex((s) => s.id === id)
  if (i < 0) return null
  for (let j = i + dir; j >= 0 && j < steps.length; j += dir) if (!steps[j].disabled) return steps[j].id
  return null
}

export const stepOfField = (steps: Step[], field: string) => steps.find((s) => s.fields.includes(field))

/** The errors whose top-level field is one of `fields`. */
export const filterErrors = (errors: FormError[], fields: string[]) => errors.filter((e) => e.path.length > 0 && fields.includes(String(e.path[0])))

/**
 * One status per step. `current` is the active step, `complete` a visited step without errors, `error` any step that
 * holds an error (even the active one, so that the state is never colour alone), `pending` the rest.
 */
export function deriveStatuses(steps: Step[], o: { activeId: string; visited: string[]; errors: FormError[] }): Record<string, StepStatus> {
  const out: Record<string, StepStatus> = {}
  for (const s of steps) {
    if (filterErrors(o.errors, s.fields).length) out[s.id] = "error"
    else if (s.id === o.activeId) out[s.id] = "current"
    else out[s.id] = o.visited.includes(s.id) ? "complete" : "pending"
  }
  return out
}

export const completedCount = (statuses: Record<string, StepStatus>) => Object.values(statuses).filter((s) => s === "complete").length

/** Spread `keys` over `count` steps in order; earlier steps take the extra ones. */
export function splitFields(keys: string[], count: number): string[][] {
  const n = Math.max(1, Math.floor(count) || 1)
  const base = Math.floor(keys.length / n)
  const extra = keys.length % n
  const out: string[][] = []
  let at = 0
  for (let i = 0; i < n; i++) {
    const size = base + (i < extra ? 1 : 0)
    out.push(keys.slice(at, at + size))
    at += size
  }
  return out
}

/** Keep only known, first-seen fields; fields no step lists go to the last step so nothing is lost. */
export function normalizeSteps(steps: Step[], keys: string[]): Step[] {
  if (!steps.length) return [{ id: "all", title: "Form", fields: [...keys] }]
  const known = new Set(keys)
  const seen = new Set<string>()
  const out = steps.map((s) => ({ ...s, fields: s.fields.filter((k) => known.has(k) && !seen.has(k) && seen.add(k)) }))
  const rest = keys.filter((k) => !seen.has(k))
  if (rest.length) out[out.length - 1] = { ...out[out.length - 1], fields: [...out[out.length - 1].fields, ...rest] }
  return out
}
