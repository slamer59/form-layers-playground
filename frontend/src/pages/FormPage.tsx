import { Link, useParams } from "@tanstack/react-router"
import { FormWorkbench } from "@/editor/FormWorkbench"

export function FormPage() {
  const { form, client } = useParams({ strict: false }) as { form: string; client: string }
  return (
    <div>
      <nav className="mx-auto flex max-w-6xl items-center gap-2 px-6 pt-6 text-sm text-muted-foreground">
        <Link to="/" className="hover:underline">Forms</Link><span>/</span>
        <span className="font-mono text-foreground">{form}</span><span>/</span><span className="font-mono text-foreground">{client}</span>
      </nav>
      <FormWorkbench key={`${form}/${client}`} form={form} client={client} />
    </div>
  )
}
