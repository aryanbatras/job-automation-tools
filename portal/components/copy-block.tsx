"use client";

import * as React from "react";
import { copyText } from "@/lib/client/api";
import { cn } from "@/lib/utils";

export function CopyBlock({
  value,
  className,
  label,
  copyLabel = "Copy",
}: {
  value: string;
  className?: string;
  label?: string;
  copyLabel?: string;
}) {
  const [copied, setCopied] = React.useState(false);
  return (
    <div className={cn("group relative bg-secondary/50", className)}>
      {label && (
        <div className="px-3 pt-2 font-mono text-micro text-foreground/60">{label}</div>
      )}
      <pre className="overflow-x-auto px-3 py-2 pr-10 font-mono text-caption leading-relaxed text-foreground/75">
        {value}
      </pre>
      <button
        onClick={async () => {
          if (await copyText(value)) {
            setCopied(true);
            setTimeout(() => setCopied(false), 1400);
          }
        }}
        className="absolute top-2 right-3 rounded-full px-2 py-0.5 text-caption text-foreground/50 transition-colors hover:bg-secondary hover:text-foreground"
        aria-label={copyLabel}
      >
        {copied ? "copied" : "copy"}
      </button>
    </div>
  );
}
