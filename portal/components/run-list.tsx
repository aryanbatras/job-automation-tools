import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { RunJournal } from "@/lib/server/runs";
import { groupRunsByDate, runTitle } from "@/lib/runs-view";
import { formatRelative } from "@/lib/utils";

function Facts({ run }: { run: RunJournal }) {
  const facts: string[] = [];
  if (run.config.keywords.length) facts.push(run.config.keywords.join(", "));
  if (run.config.channels.length) facts.push(run.config.channels.join(", "));
  if (run.config.jobId) facts.push(run.config.jobId);
  if (!facts.length) return null;
  return <p className="mt-1 truncate text-caption text-muted-foreground">{facts.join(" · ")}</p>;
}

export function RunList({
  runs,
  empty = "No runs yet.",
}: {
  runs: RunJournal[];
  empty?: string;
}) {
  if (runs.length === 0) {
    return <p className="rounded-2xl bg-card px-4 py-4 text-label text-muted-foreground">{empty}</p>;
  }

  return (
    <div className="space-y-6">
      {groupRunsByDate(runs).map((group) => (
        <section key={group.label} className="space-y-2">
          <h3 className="px-1 text-caption font-medium uppercase tracking-wide text-muted-foreground">{group.label}</h3>
          <ul className="grid gap-2 sm:grid-cols-2">
            {group.runs.map((run) => (
              <li key={run.id} className="min-w-0">
                <Link
                  href={`/automation/runs/${run.id}`}
                  className="group flex h-full min-w-0 flex-col rounded-2xl bg-card px-4 py-3.5 transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                >
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-body font-semibold leading-5">{runTitle(run.mode)}</p>
                      <p className="mt-0.5 text-caption capitalize text-muted-foreground">
                        {run.status.replaceAll("_", " ")}
                      </p>
                    </div>
                    <ArrowUpRight
                      className="mt-0.5 size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
                      aria-hidden="true"
                    />
                  </div>
                  <Facts run={run} />
                  <p className="mt-1 line-clamp-2 break-words text-label leading-5 text-muted-foreground">
                    {run.summary || run.error?.message || `${run.counts.candidates} found · ${run.counts.failed} failed`}
                  </p>
                  <div className="mt-auto flex items-center justify-between gap-3 pt-3">
                    <span className="truncate font-mono text-micro text-muted-foreground">{run.id}</span>
                    <span className="shrink-0 text-caption text-muted-foreground">{formatRelative(run.createdAt)}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
