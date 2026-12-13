"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LayoutGrid, List } from "lucide-react";

export function JobsView({ view }: { view: "cards" | "list" }) {
  const params = useSearchParams();
  const href = (next: "cards" | "list") => {
    const query = new URLSearchParams(params.toString());
    query.set("view", next);
    return `/jobs?${query.toString()}`;
  };

  return (
    <span className="flex items-center gap-0.5 rounded-full bg-card p-0.5" role="group" aria-label="Job view">
      <Link
        href={href("cards")}
        aria-current={view === "cards" ? "page" : undefined}
        aria-label="Card view"
        className="grid size-7 place-items-center rounded-full text-muted-foreground hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground"
      >
        <LayoutGrid className="size-3.5" aria-hidden="true" />
      </Link>
      <Link
        href={href("list")}
        aria-current={view === "list" ? "page" : undefined}
        aria-label="List view"
        className="grid size-7 place-items-center rounded-full text-muted-foreground hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground"
      >
        <List className="size-3.5" aria-hidden="true" />
      </Link>
    </span>
  );
}
