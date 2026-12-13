"use client";

import * as React from "react";

export interface TimelineEvent {
  at: string;
  level: "info" | "warn" | "error";
  type: string;
  message: string;
}

const TOOL_PREFIX = /^(ran|failed)\s+([^\s·]+)\s*(?:·\s*)?(.*)$/s;

function prettyTool(name: string) {
  const short = name
    .replace(/^mcp__[^_]+__/, "")
    .replace(/^playwright_browser_/, "browser ")
    .replace(/[_-]+/g, " ")
    .trim();
  return short || "tool";
}

function timeOf(at: string) {
  const date = new Date(at);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}

function toneFor(event: TimelineEvent) {
  if (event.level === "error") return "border-l-[var(--bad)]";
  if (event.level === "warn") return "border-l-[var(--warn)]";
  if (event.type === "tool") return "border-l-[var(--accent-foreground)]";
  return "border-l-[var(--border)]";
}

type Filter = "all" | "actions" | "notes";

export function RunTimeline({ events, status }: { events: TimelineEvent[]; status?: string }) {
  const live = Boolean(status && ["starting", "running", "waiting_for_mcp"].includes(status));
  const [filter, setFilter] = React.useState<Filter>("all");
  const ordered = [...events].reverse();
  const actions = ordered.filter((event) => event.type === "tool");
  const notes = ordered.filter((event) => event.type !== "tool");
  const visible = filter === "actions" ? actions : filter === "notes" ? notes : ordered;

  const tabs: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "All", count: ordered.length },
    { id: "actions", label: "Actions", count: actions.length },
    { id: "notes", label: "Messages", count: notes.length },
  ];

  if (events.length === 0) {
    return (
      <p className="mt-4 rounded-xl bg-secondary px-4 py-3 text-label text-muted-foreground">
        {live
          ? "The run is live. Its actions appear here as the agent works."
          : "No events were recorded for this run. Open the raw log for the agent output."}
      </p>
    );
  }

  return (
    <div className="mt-4 space-y-4">
      <div role="tablist" aria-label="Timeline filter" className="flex flex-wrap gap-1.5">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={filter === tab.id}
            onClick={() => setFilter(tab.id)}
            className={
              filter === tab.id
                ? "rounded-full bg-accent px-3 py-1 text-caption font-medium text-accent-foreground"
                : "rounded-full bg-secondary px-3 py-1 text-caption text-muted-foreground hover:text-foreground"
            }
          >
            {tab.label}
            <span className="ml-1.5 font-mono text-micro opacity-60">{tab.count}</span>
          </button>
        ))}
      </div>

      <ol className="space-y-1.5">
        {visible.map((event, index) => {
          const tool = event.type === "tool" ? event.message.match(TOOL_PREFIX) : null;
          const failed = Boolean(tool && tool[1] === "failed");
          return (
            <li
              key={`${event.at}-${index}`}
              className={`grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 rounded-r-xl border-l-2 py-2 pl-3 pr-2 text-label ${toneFor(event)}`}
            >
              <time className="pt-0.5 font-mono text-caption tabular-nums text-muted-foreground">
                {timeOf(event.at)}
              </time>
              {tool ? (
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span
                      className={
                        failed
                          ? "font-mono text-caption font-medium text-[var(--bad-ink)]"
                          : "font-mono text-caption font-medium text-foreground"
                      }
                    >
                      {prettyTool(tool[2])}
                    </span>
                    <span className="text-micro uppercase tracking-wide text-muted-foreground">
                      {failed ? "failed" : "done"}
                    </span>
                  </div>
                  {tool[3] && (
                    <p className="mt-0.5 break-words text-caption text-muted-foreground">{tool[3]}</p>
                  )}
                </div>
              ) : (
                <div className="min-w-0">
                  {event.type !== "message" && (
                    <span className="mr-2 font-mono text-micro uppercase tracking-wide text-muted-foreground">
                      {event.type.replaceAll("_", " ")}
                    </span>
                  )}
                  <span
                    className={
                      event.level === "error"
                        ? "break-words text-[var(--bad-ink)]"
                        : event.level === "warn"
                          ? "break-words text-[var(--warn-ink)]"
                          : "break-words text-muted-foreground"
                    }
                  >
                    {event.message}
                  </span>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {visible.length === 0 && (
        <p className="rounded-xl bg-secondary px-4 py-3 text-label text-muted-foreground">
          Nothing in this view yet.
        </p>
      )}
    </div>
  );
}
