import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { InspectorBody, type InspectorBodyProps } from "./InspectorBody"
import { kindOf } from "./overlay"

export type { Dependency } from "./InspectorBody"

export type FieldInspectorPanelProps = InspectorBodyProps & {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** Slide-over wrapper around InspectorBody. Kept for callers that want an overlay; FormPage docks the body instead. */
export function FieldInspectorPanel({ open, onOpenChange, ...body }: FieldInspectorPanelProps) {
  return (
    // Non-modal: the form behind the panel stays usable, so you can pick another field while editing.
    <Sheet open={open} onOpenChange={onOpenChange} modal={false}>
      <SheetContent side="right" showCloseButton showOverlay={false} className="overflow-y-auto sm:max-w-sm" data-testid="field-inspector">
        <SheetHeader>
          <SheetTitle className="font-mono">{body.fieldKey}</SheetTitle>
          <SheetDescription>
            {kindOf(body.prop)} · editing layer <b>{body.layerName}</b>
          </SheetDescription>
        </SheetHeader>
        <InspectorBody {...body} className="px-4 pb-4" />
      </SheetContent>
    </Sheet>
  )
}
