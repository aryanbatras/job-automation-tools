"use client";

import * as React from "react";

export interface Flash {
  project: string;
  preview: string;
  quality: number;
}

/**
 * The whole point of clicking a prompt is to take it. This is the receipt:
 * one violet block, one line, gone in a second.
 */
export function CopyFlash({ flash }: { flash: Flash | null }) {
  if (!flash) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-6 z-[80] flex justify-center md:inset-x-0 md:bottom-10"
    >
      <div className="rise flex w-full max-w-130 items-start gap-4 rounded-2xl bg-primary px-6 py-4 text-primary-foreground">
        <div className="min-w-0">
          <p className="text-lead leading-tight font-medium tracking-[-0.01em]">Prompt copied</p>
          <p className="mt-1 line-clamp-1 font-mono text-caption text-primary-foreground/70">
            {flash.project} · {flash.preview}
          </p>
        </div>
        <span className="numeral ml-auto shrink-0 font-mono text-micro text-primary-foreground/50">
          {flash.quality}
        </span>
      </div>
    </div>
  );
}
