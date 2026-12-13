import * as React from "react";
import { cn } from "@/lib/utils";

export function Stat({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: "neutral" | "good" | "warn" | "bad";
}) {
  return (
    <div className="min-w-0">
      <div className="text-caption text-muted-foreground">{label}</div>
      <div
        className={cn(
          "numeral mt-1 text-heading leading-none",
          tone === "good" && "text-[var(--good-ink)]",
          tone === "warn" && "text-[var(--warn-ink)]",
          tone === "bad" && "text-[var(--bad-ink)]",
        )}
      >
        {value}
      </div>
      {hint && <div className="mt-1 text-caption text-muted-foreground">{hint}</div>}
    </div>
  );
}

export function StatStrip({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-6 rounded-2xl bg-card px-5 py-4 sm:grid-cols-4 sm:px-6">
      {children}
    </div>
  );
}
