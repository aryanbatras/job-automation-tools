import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Inputs are quiet boxes: one hairline, a surface, and a ring on focus.
 */
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-10 w-full min-w-0 rounded-full border-0 bg-card px-4 py-1 text-body outline-none transition-colors",
        "placeholder:text-foreground/35 focus-visible:bg-secondary focus-visible:ring-2 focus-visible:ring-ring/20 disabled:pointer-events-none disabled:opacity-50",
        "file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-body file:font-medium",
        className,
      )}
      {...props}
    />
  );
}

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex min-h-16 w-full rounded-2xl border-0 bg-card px-4 py-3 text-body outline-none transition-colors",
        "placeholder:text-foreground/35 focus-visible:bg-secondary focus-visible:ring-2 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export { Input, Textarea };
