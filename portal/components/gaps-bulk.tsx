"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiSend } from "@/lib/client/api";

export interface GapItem {
  label: string;
  status: string;
}

const ACTIONS = [
  { status: "prefer_not_to_disclose", label: "Prefer not to disclose" },
  { status: "not_applicable", label: "Does not apply" },
] as const;

/**
 * Answer many waiting questions at once. Only a status can be set in bulk,
 * because one value cannot answer different questions. A real answer is still
 * added one question at a time.
 */
export function GapsBulk({ items }: { items: GapItem[] }) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState<string | null>(null);

  const allSelected = items.length > 0 && selected.length === items.length;

  function toggle(label: string) {
    setSelected((current) =>
      current.includes(label) ? current.filter((item) => item !== label) : [...current, label],
    );
  }

  async function apply(status: (typeof ACTIONS)[number]["status"], label: string) {
    if (selected.length === 0) return;
    setBusy(status);
    try {
      const result = await apiSend<{ added: number; skipped: number }>(
        "/api/profile/answers/bulk",
        "POST",
        { labels: selected, status },
      );
      const parts = [`${result.added} answered`];
      if (result.skipped > 0) parts.push(`${result.skipped} already had an answer`);
      toast.success(parts.join(" · "));
      setSelected([]);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not save the answers");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-secondary px-3 py-2">
        <label className="flex items-center gap-2 text-label">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={(event) => setSelected(event.target.checked ? items.map((item) => item.label) : [])}
            aria-label="Select every question"
          />
          Select all
        </label>
        <span className="text-caption text-muted-foreground">{selected.length} selected</span>
        <span className="ml-auto flex flex-wrap gap-2">
          {ACTIONS.map((action) => (
            <Button
              key={action.status}
              size="sm"
              variant="outline"
              disabled={busy !== null || selected.length === 0}
              onClick={() => void apply(action.status, action.label)}
            >
              {busy === action.status ? "Saving…" : action.label}
            </Button>
          ))}
        </span>
      </div>

      <ul className="space-y-2 text-label">
        {items.map((item, index) => (
          <li
            key={`${item.label}-${index}`}
            className="flex flex-wrap items-center gap-2 rounded-xl bg-secondary px-3 py-2"
          >
            <input
              type="checkbox"
              checked={selected.includes(item.label)}
              onChange={() => toggle(item.label)}
              aria-label={`Select ${item.label}`}
            />
            <span className="min-w-0 flex-1 break-words">{item.label}</span>
            <span className="font-mono text-caption text-muted-foreground">{item.status}</span>
            <a
              href={`/profile?tab=answers&label=${encodeURIComponent(item.label)}`}
              className="rounded-lg bg-card px-2.5 py-1 text-caption font-medium text-primary"
            >
              Answer
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
