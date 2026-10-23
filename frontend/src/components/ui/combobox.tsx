"use client"

import { CheckIcon, ChevronsUpDownIcon } from "lucide-react"
import * as React from "react"
import { cn } from "cn"
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

export type ComboboxOption = {
  value: string | number | boolean
  label: string
  disabled?: boolean
}

export type ComboboxProps = {
  id?: string
  value?: string | number | boolean
  onChange: (value: ComboboxOption["value"]) => void
  options: ComboboxOption[]
  placeholder?: string
  disabled?: boolean
  ariaLabel?: string
  invalid?: boolean
  className?: string
}

/** Single-value searchable select: trigger + popover + cmdk command list. */
export function Combobox({
  id,
  value,
  onChange,
  options,
  placeholder = "Select...",
  disabled,
  ariaLabel,
  invalid,
  className,
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false)
  const selected = options.find((option) => option.value === value)
  const emptyLabel = placeholder || "Select..."

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        className={cn(
          "flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50",
          className
        )}
      >
        <span
          data-slot="combobox-value"
          className={cn("line-clamp-1 text-left", !selected && "text-muted-foreground")}
        >
          {selected?.label ?? emptyLabel}
        </span>
        <ChevronsUpDownIcon className="pointer-events-none size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent className="w-(--anchor-width) min-w-56 p-0">
        <Command>
          <CommandInput
            placeholder={emptyLabel}
            aria-label={ariaLabel ? `Search ${ariaLabel}` : "Search options"}
          />
          <CommandList>
            <CommandEmpty>No results found.</CommandEmpty>
            {options.map((option) => {
              const key = String(option.value)
              return (
                <CommandItem
                  key={key}
                  value={key}
                  keywords={[option.label]}
                  disabled={option.disabled}
                  data-checked={option.value === value || undefined}
                  onSelect={() => {
                    onChange(option.value)
                    setOpen(false)
                  }}
                >
                  <CheckIcon
                    className={cn(
                      "size-4",
                      option.value === value ? "opacity-100" : "opacity-0"
                    )}
                  />
                  {option.label}
                </CommandItem>
              )
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
