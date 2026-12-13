import Link from "next/link";
import { Inbox, Mail, PlayCircle } from "lucide-react";
import { finderView } from "@/lib/server/job-finder";
import { CopyEmails } from "@/components/job-finder/finder-tools";
import { formatRelative } from "@/lib/utils";

export const dynamic = "force-dynamic";

const age = (days: number | null) =>
  days === null ? "age unknown" : days === 0 ? "today" : days === 1 ? "1 day ago" : `${days} days ago`;

export default async function JobFinderPage() {
  const view = finderView();

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-2">
        {[
          ["Emails", view.emails.length],
          ["Posts", view.kept.length],
          ["Dropped", view.dropped.length],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-2xl bg-card px-4 py-3">
            <p className="text-caption text-muted-foreground">{label}</p>
            <p className="numeral text-heading leading-tight">{value}</p>
          </div>
        ))}
      </div>

      <section className="rounded-2xl bg-card px-5 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="flex items-center gap-2 text-title font-semibold">
            <Mail className="size-4" aria-hidden="true" />
            {view.emails.length} email{view.emails.length === 1 ? "" : "s"}
          </p>
          <span className="text-caption text-muted-foreground">
            {view.lastRunAt ? `Last read ${formatRelative(view.lastRunAt)}` : "No posts read yet"}
          </span>
        </div>
        <div className="mt-3">
          <CopyEmails commaSeparated={view.commaSeparated} />
        </div>
      </section>

      <section className="min-w-0 space-y-2">
        <h2 className="text-title font-semibold">Emails</h2>
        {view.kept.length === 0 ? (
          <div className="rounded-2xl bg-card px-5 py-8">
            <Inbox className="size-6 text-muted-foreground" aria-hidden="true" />
            <p className="mt-3 text-title font-semibold">No emails yet</p>
            <p className="mt-1 text-label text-muted-foreground">
              A posts run reads recruiter posts and keeps the emails inside the time window.
            </p>
            <Link
              href="/automation/runs"
              className="mt-4 inline-flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-label font-medium text-primary-foreground"
            >
              <PlayCircle className="size-4" aria-hidden="true" />
              Start a run
            </Link>
          </div>
        ) : (
          <ul className="space-y-1">
            {view.kept.map((row) => (
              <li key={row.email} className="rounded-2xl px-4 py-3 hover:bg-card">
                <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3">
                  <span className="min-w-0 break-words font-mono text-label sm:flex-1">{row.email}</span>
                  <span className="text-caption text-muted-foreground">{age(row.ageDays)}</span>
                </div>
                <p className="mt-1 text-caption text-muted-foreground">
                  {row.roles.length ? row.roles.join(" · ") : "no role words"} · {row.author || "unknown author"}
                  {row.postUrl ? (
                    <>
                      {" · "}
                      <a href={row.postUrl} target="_blank" rel="noreferrer noopener" className="text-primary">
                        post
                      </a>
                    </>
                  ) : null}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {view.dropped.length > 0 && (
        <details className="rounded-2xl bg-card px-5 py-4">
          <summary className="cursor-pointer text-label font-medium text-muted-foreground">
            Dropped · {view.dropped.length}
          </summary>
          <ul className="mt-3 space-y-2">
            {view.dropped.map((row, index) => (
              <li key={`${row.postUrl}-${index}`} className="rounded-xl bg-secondary/40 px-3 py-2">
                <p className="truncate text-label">
                  {row.author || "Unknown author"} · {age(row.ageDays)}
                </p>
                <p className="text-caption text-[var(--bad-ink)]">{row.reasons.join("; ") || "dropped"}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
