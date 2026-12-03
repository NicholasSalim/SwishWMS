import * as React from "react";
import { cn } from "@/lib/utils";

export interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "error" | "success";
}

export function Alert({
  className,
  variant = "default",
  ...props
}: AlertProps) {
  return (
    <div
      role="alert"
      className={cn(
        "rounded-md border px-3.5 py-2.5 text-sm leading-relaxed",
        variant === "default" && "border-border bg-muted text-foreground",
        variant === "error" &&
          "border-destructive/40 bg-destructive/10 text-destructive",
        variant === "success" &&
          "border-border bg-secondary text-foreground font-medium",
        className,
      )}
      {...props}
    />
  );
}
