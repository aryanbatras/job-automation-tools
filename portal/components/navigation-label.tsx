"use client";

import { useLinkStatus } from "next/link";

export function NavigationLabel({ children }: { children: string }) {
  const { pending } = useLinkStatus();
  return (
    <span className="relative truncate">
      {children}
      {pending && <span className="ml-1 text-primary" aria-hidden="true">…</span>}
      <span className="sr-only" role="status">{pending && `Loading ${children}`}</span>
    </span>
  );
}
