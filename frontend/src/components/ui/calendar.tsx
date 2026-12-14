"use client"

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import * as React from "react"
import {
  DayPicker,
  getDefaultClassNames,
  type DayPickerProps,
  type Matcher,
} from "react-day-picker"
import { cn } from "cn"
import "react-day-picker/style.css"

export type CalendarProps = {
  id?: string
  className?: string
  selected?: Date | undefined
  onSelect?: (date: Date | undefined) => void
  disabled?: Matcher | Matcher[]
  defaultMonth?: Date
  month?: Date
  onMonthChange?: (month: Date) => void
  showOutsideDays?: boolean
}

/** shadcn-style single-date Calendar on react-day-picker. */
export function Calendar({
  id,
  className,
  selected,
  onSelect,
  disabled,
  defaultMonth,
  month,
  onMonthChange,
  showOutsideDays = false,
}: CalendarProps) {
  const defaultClassNames = getDefaultClassNames()

  return (
    <DayPicker
      id={id}
      mode="single"
      selected={selected}
      onSelect={onSelect}
      defaultMonth={defaultMonth}
      month={month}
      onMonthChange={onMonthChange}
      disabled={disabled}
      showOutsideDays={showOutsideDays}
      className={cn("rdp-root w-fit bg-background p-3", className)}
      classNames={{
        root: cn(
          "[--rdp-accent-color:var(--primary)] [--rdp-accent-background-color:var(--accent)]",
          defaultClassNames.root
        ),
        months: cn("relative flex flex-col gap-4", defaultClassNames.months),
        month: cn("flex flex-col gap-4", defaultClassNames.month),
        month_caption: cn(
          "flex h-8 items-center justify-center px-8",
          defaultClassNames.month_caption
        ),
        caption_label: cn(
          "text-sm font-medium select-none",
          defaultClassNames.caption_label
        ),
        nav: cn(
          "absolute inset-x-0 top-0 flex items-center justify-between",
          defaultClassNames.nav
        ),
        button_previous: cn(
          "inline-flex size-7 items-center justify-center rounded-md p-0 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50",
          defaultClassNames.button_previous
        ),
        button_next: cn(
          "inline-flex size-7 items-center justify-center rounded-md p-0 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50",
          defaultClassNames.button_next
        ),
        month_grid: cn("w-full border-collapse", defaultClassNames.month_grid),
        weekdays: cn("flex", defaultClassNames.weekdays),
        weekday: cn(
          "flex-1 rounded-md text-[0.8rem] font-normal text-muted-foreground select-none",
          defaultClassNames.weekday
        ),
        week: cn("mt-2 flex w-full", defaultClassNames.week),
        day: cn("relative flex-1 p-0 text-center", defaultClassNames.day),
        day_button: cn(
          "inline-flex size-8 items-center justify-center rounded-md p-0 text-sm font-normal transition-colors outline-none select-none hover:bg-accent hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-selected:opacity-100",
          defaultClassNames.day_button
        ),
        selected: cn(
          "rounded-md bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground",
          defaultClassNames.selected
        ),
        today: cn(
          "rounded-md bg-accent text-accent-foreground",
          defaultClassNames.today
        ),
        outside: cn("text-muted-foreground", defaultClassNames.outside),
        disabled: cn("text-muted-foreground opacity-50", defaultClassNames.disabled),
      }}
      components={{
        Chevron: ({
          orientation,
          className: chevronClassName,
          ...props
        }: React.ComponentProps<
          NonNullable<NonNullable<DayPickerProps["components"]>["Chevron"]>
        >) =>
          orientation === "left" ? (
            <ChevronLeftIcon
              className={cn("size-4", chevronClassName)}
              {...props}
            />
          ) : (
            <ChevronRightIcon
              className={cn("size-4", chevronClassName)}
              {...props}
            />
          ),
      }}
    />
  )
}
