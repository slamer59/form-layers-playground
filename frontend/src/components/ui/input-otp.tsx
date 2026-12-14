"use client"

import { OTPField } from "@base-ui/react/otp-field"
import { cn } from "cn"

export const OTP_LENGTH = 6

export type InputOTPProps = {
  id?: string
  value?: string
  onValueChange?: (value: string) => void
  length?: number
  disabled?: boolean
  invalid?: boolean
  className?: string
}

/** shadcn-style one-time-code input: six separate rounded slots, numeric only. */
export function InputOTP({
  id,
  value,
  onValueChange,
  length = OTP_LENGTH,
  disabled,
  invalid,
  className,
}: InputOTPProps) {
  return (
    <OTPField.Root
      id={id}
      length={length}
      value={value ?? ""}
      onValueChange={(next) => onValueChange?.(next)}
      validationType="numeric"
      disabled={disabled}
      data-invalid={invalid || undefined}
      className={cn("flex items-center gap-2", className)}
    >
      {Array.from({ length }, (_, index) => (
        <OTPField.Input
          key={index}
          aria-label={
            index === 0 ? undefined : `Character ${index + 1} of ${length}`
          }
          className="size-9 rounded-md border border-input bg-transparent text-center text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-filled:border-primary dark:bg-input/30"
        />
      ))}
    </OTPField.Root>
  )
}
