// Edit-mode chrome around ANY renderer, without touching the renderers.
//
// Design choice: absolutely positioned overlay boxes measured from the matched DOM node, NOT data attributes
// set on the renderer's DOM. Reasons: (1) React owns the renderer DOM; attributes/classes we add can be wiped or
// leak when it reconciles, and we would need a MutationObserver that reacts to our own mutations; (2) the overlay
// layer is a sibling of the form, so nothing we draw can change the renderer's layout or event targets; (3) the
// same code works for every renderer. Cost: a re-measure on DOM/size changes (MutationObserver + ResizeObserver,
// rAF-throttled, state only updates when a rect really changed).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { buildIndex, keyOfTarget, locateFields } from "./mapField"

export type FieldTags = { hidden?: boolean; dependsOn?: string }
type Box = { key: string; x: number; y: number; w: number; h: number }

const same = (a: Box[], b: Box[]) =>
  a.length === b.length && a.every((r, i) => r.key === b[i].key && r.x === b[i].x && r.y === b[i].y && r.w === b[i].w && r.h === b[i].h)

export type EditableFormProps = {
  schema: { properties?: Record<string, unknown> }
  uischema: unknown
  children: ReactNode
  enabled: boolean
  selected: string | null
  onSelect: (key: string | null) => void
  /** Per-field tags shown in edit mode (hidden / depends-on). */
  tags?: Record<string, FieldTags>
  /** Fields the overlay hides: not rendered by the renderer, so they get a strip with an Edit button each. */
  hiddenFields?: { key: string; label: string }[]
}

export function EditableForm({ schema, uischema, children, enabled, selected, onSelect, tags = {}, hiddenFields = [] }: EditableFormProps) {
  const idx = useMemo(() => buildIndex(schema, uischema), [schema, uischema])
  const content = useRef<HTMLDivElement>(null)
  const fields = useRef(new Map<string, HTMLElement>())
  const [boxes, setBoxes] = useState<Box[]>([])
  const [hover, setHover] = useState<string | null>(null)

  const measure = useCallback(() => {
    const root = content.current
    if (!root || !enabled) { fields.current = new Map(); setBoxes((b) => (b.length ? [] : b)); return }
    fields.current = locateFields(root, idx)
    const o = root.getBoundingClientRect()
    const next: Box[] = []
    for (const [key, el] of fields.current) {
      const r = el.getBoundingClientRect()
      if (r.width < 4 || r.height < 4) continue
      next.push({ key, x: Math.round(r.left - o.left), y: Math.round(r.top - o.top), w: Math.round(r.width), h: Math.round(r.height) })
    }
    setBoxes((prev) => (same(prev, next) ? prev : next))
  }, [enabled, idx])

  useLayoutEffect(measure, [measure, children])
  useEffect(() => {
    const root = content.current
    if (!root || !enabled) return
    let raf = 0
    const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure) }
    const mo = new MutationObserver(schedule)
    mo.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "style", "hidden", "data-state", "open"] })
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule)
    ro?.observe(root)
    window.addEventListener("resize", schedule)
    return () => { cancelAnimationFrame(raf); mo.disconnect(); ro?.disconnect(); window.removeEventListener("resize", schedule) }
  }, [enabled, measure])

  // Esc deselects (unless a popup/select already used the key).
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) onSelect(null) }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [enabled, onSelect])

  const keyAt = (e: { target: EventTarget }) => (e.target instanceof Element ? keyOfTarget(e.target, fields.current) : null)

  return (
    <div>
      {enabled && hiddenFields.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-dashed bg-muted/40 p-2 text-sm" data-testid="hidden-fields">
          <span className="font-medium text-muted-foreground">Hidden fields</span>
          {hiddenFields.map((f) => (
            <span key={f.key} className={cn("inline-flex items-center gap-2 rounded-md border bg-background py-0.5 pl-2 pr-0.5", selected === f.key && "border-primary bg-primary/10")}>
              <span className="font-mono text-xs">{f.label}</span>
              <Button size="xs" variant={selected === f.key ? "default" : "outline"} aria-label={`Edit ${f.label}`} onClick={() => onSelect(f.key)}>Edit</Button>
            </span>
          ))}
        </div>
      )}
      <div className="relative" data-editable-form={enabled || undefined} onMouseLeave={enabled ? () => setHover(null) : undefined}>
        <div
          ref={content}
          onClickCapture={enabled ? (e) => onSelect(keyAt(e)) : undefined}
          onMouseOverCapture={enabled ? (e) => { const k = keyAt(e); setHover((h) => (h === k ? h : k)) } : undefined}
        >
          {children}
        </div>
        {enabled && (
          <div aria-hidden={false} className="pointer-events-none absolute inset-0" data-testid="edit-overlay">
            {boxes.map((b) => {
              const sel = b.key === selected, hot = b.key === hover, t = tags[b.key]
              // Nested keys (dotted) get the same box + pill; layout is top-level only, so boxes are never draggable.
              return (
                <div key={b.key} data-field-box={b.key} data-selected={sel || undefined}
                  className={cn("absolute rounded-md border border-dashed border-border/70 transition-colors",
                    hot && "border-primary", sel && "border-solid border-primary bg-primary/10")}
                  style={{ left: b.x - 4, top: b.y - 4, width: b.w + 8, height: b.h + 8 }}>
                  <div className="absolute -top-2.5 right-2 flex gap-1 text-[11px] leading-none">
                    {t?.hidden && <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-muted-foreground">hidden</span>}
                    {t?.dependsOn && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-amber-800 dark:bg-amber-950 dark:text-amber-300">{t.dependsOn}</span>}
                    <button type="button"  aria-label={`Edit ${b.key}`} onClick={() => onSelect(b.key)}
                      className={cn("pointer-events-auto rounded-full bg-primary px-2 py-0.5 font-mono text-primary-foreground", sel || hot ? "inline-block" : "sr-only focus-visible:not-sr-only focus-visible:inline-block")}>
                      Edit
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
