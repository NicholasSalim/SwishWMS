"use client";

import * as React from "react";
import {
  isIntegerOnlyStep,
  isNonNegativeMin,
  isValidNumericPaste,
  shouldBlockNumericKey,
} from "@/lib/numeric-input";
import { cn } from "@/lib/utils";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export function Input({
  className,
  type = "text",
  min,
  step,
  inputMode,
  onKeyDown,
  onPaste,
  ...props
}: InputProps) {
  const isNumber = type === "number";
  const allowNegative = !isNonNegativeMin(min);
  const allowDecimal = !isIntegerOnlyStep(step);

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (
      isNumber &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      shouldBlockNumericKey(event.key, { allowNegative, allowDecimal })
    ) {
      event.preventDefault();
      return;
    }
    onKeyDown?.(event);
  }

  function handlePaste(event: React.ClipboardEvent<HTMLInputElement>) {
    if (isNumber) {
      const pasted = event.clipboardData.getData("text");
      if (!isValidNumericPaste(pasted, { allowNegative, allowDecimal })) {
        event.preventDefault();
        return;
      }
    }
    onPaste?.(event);
  }

  return (
    <input
      type={type}
      min={min}
      step={step}
      inputMode={
        inputMode ?? (isNumber ? (allowDecimal ? "decimal" : "numeric") : undefined)
      }
      onKeyDown={isNumber ? handleKeyDown : onKeyDown}
      onPaste={isNumber ? handlePaste : onPaste}
      suppressHydrationWarning
      className={cn(
        "flex h-9 w-full min-w-0 max-w-full rounded-md border border-input bg-input-bg px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
