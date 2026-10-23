import { useParams } from "@tanstack/react-router"
import { FormWorkbench, type Renderer } from "@/editor/FormWorkbench"
import { SHOWCASES } from "@/layout/AppSidebar"

// Every widget of the registry, shown by one library. The "sandbox" client has its own overlay, so editing here never touches a real client.
export function Showcase() {
  const { renderer } = useParams({ strict: false }) as { renderer: string }
  const meta = SHOWCASES.find((s) => s.id === renderer)
  if (!meta) return <p className="p-6 text-destructive">Unknown show-case “{renderer}”.</p>
  return (
    <FormWorkbench
      key={renderer} form="showcase" client="sandbox" renderer={renderer as Renderer} lockRenderer resettable
      title={meta.label} subtitle={`Every widget of the registry with its default shadcn UI (${meta.hint}). Turn on Edit mode to change it.`}
    />
  )
}
