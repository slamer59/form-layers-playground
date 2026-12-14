// Every field the editor can select, including nested ones whose overlay key is dotted. The list is
// built from GET /api/forms/{form}/fields; branches sharing one path are shown once with their tags.
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import type { CatalogueField } from "./catalogue"

export type FieldListProps = {
  items: CatalogueField[]
  selected: string | null
  onSelect: (key: string) => void
  className?: string
}

export function FieldList({ items, selected, onSelect, className }: FieldListProps) {
  return (
    <div className={cn("space-y-1", className)}>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Fields</p>
      <ul aria-label="Fields" className="max-h-56 space-y-0.5 overflow-auto rounded-md border bg-background p-1">
        {items.map((item) => (
          <li key={item.key}>
            <button
              type="button"
              data-field-key={item.key}
              aria-pressed={selected === item.key}
              onClick={() => onSelect(item.key)}
              className={cn(
                "flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm hover:bg-muted",
                selected === item.key && "bg-muted font-medium",
              )}
              style={{ paddingLeft: `${0.5 + item.depth * 0.75}rem` }}
            >
              <span className="min-w-0 truncate">{item.title}</span>
              {item.branches.length > 0 && (
                <Badge variant="outline" className="shrink-0 text-[10px]">{item.branches.join(" · ")}</Badge>
              )}
              <span className="ml-auto shrink-0 font-mono text-[10px] text-muted-foreground">{item.key}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
