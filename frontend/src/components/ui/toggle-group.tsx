"use client"

import { Toggle as TogglePrimitive } from "@base-ui/react/toggle"
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group"
import { cn } from "cn"

export type ToggleGroupProps = Omit<
  ToggleGroupPrimitive.Props,
  "value" | "defaultValue" | "onValueChange" | "multiple"
> & {
  /** `single` keeps one value pressed, `multiple` keeps an array. */
  type?: "single" | "multiple"
  /** single: one value; multiple: an array. */
  value?: string | string[]
  onValueChange?: (value: string | string[]) => void
  className?: string
}

/** Segmented toggle group. Single mode reports the first pressed value (or ""). */
function ToggleGroup({
  className,
  type = "single",
  value,
  onValueChange,
  children,
  ...props
}: ToggleGroupProps) {
  const values =
    value === undefined ? undefined : Array.isArray(value) ? value : [value]

  return (
    <ToggleGroupPrimitive
      data-slot="toggle-group"
      data-type={type}
      multiple={type === "multiple"}
      value={values}
      onValueChange={(next) =>
        onValueChange?.(type === "multiple" ? next : (next[0] ?? ""))
      }
      className={cn(
        "inline-flex w-fit items-center gap-0.5 rounded-lg border border-input bg-muted/50 p-0.5",
        className
      )}
      {...props}
    >
      {children}
    </ToggleGroupPrimitive>
  )
}

function ToggleGroupItem({
  className,
  ...props
}: TogglePrimitive.Props) {
  return (
    <TogglePrimitive
      data-slot="toggle-group-item"
      className={cn(
        "inline-flex h-7 min-w-7 items-center justify-center rounded-md px-2.5 text-sm font-medium whitespace-nowrap transition-colors outline-none select-none hover:bg-background/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 data-pressed:bg-background data-pressed:text-foreground data-pressed:shadow-sm [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    />
  )
}

export { ToggleGroup, ToggleGroupItem }
