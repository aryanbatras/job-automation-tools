import Link from "next/link";
import path from "node:path";
import { CheckCircle2, ExternalLink, Inbox, Plus } from "lucide-react";
import { JOB_STATUSES, listJobs, queueCounts } from "@/lib/server/jobs";
import { linkedinCountView } from "@/lib/server/linkedin-count";
import { readSettings } from "@/lib/server/settings";
import { localDir, readJson } from "@/lib/server/store";
import { readUiMode } from "@/lib/server/ui-mode";
import { runPreflight } from "@/lib/server/preflight";
import { JobCreate } from "@/components/job-create";
import { RunStart } from "@/components/run-start";
import { JobRowActions } from "@/components/job-row-actions";
import { FitBadge } from "@/components/empty-state";
import { JobsView } from "@/components/jobs-view";
import { StatusDot, toneForStatus } from "@/components/status-dot";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";

export const dynamic = "force-dynamic";

const param = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const mode = await readUiMode();
  const filters = {
    q: param(params.q),
    status: param(params.status) || (param(params.applied) ? "applied" : ""),
    source: param(params.source),
    company: param(params.company),
    fit: param(params.fit),
    outcome: param(params.outcome),
    archived: param(params.archived) || "false",
    limit: 100,
  };
  const view: "cards" | "list" = param(params.view) === "list" ? "list" : "cards";
  const { items, total, facets } = listJobs(filters);
  const counts = queueCounts();
  const laneCounts = listJobs({ archived: filters.archived, limit: 1 }).facets.source;
  const laneHref = (source: string) => {
    const query = new URLSearchParams();
    if (filters.q) query.set("q", filters.q);
    if (filters.status) query.set("status", filters.status);
    if (filters.company) query.set("company", filters.company);
    if (filters.archived !== "false") query.set("archived", filters.archived);
    if (view === "list") query.set("view", "list");
    if (source) query.set("source", source);
    const value = query.toString();
    return value ? `/jobs?${value}` : "/jobs";
  };
  const settings = readSettings();
  const preferences = readJson<{ search?: { keywords?: string[]; excludeWords?: string[]; maxPages?: number } }>(
    path.join(localDir, "preferences.json"),
    {},
  );
  const keywords = Array.isArray(preferences.search?.keywords) ? preferences.search.keywords : [];
  const negatives = Array.isArray(preferences.search?.excludeWords) ? preferences.search.excludeWords : [];
  const preflight = await runPreflight();
  // The LinkedIn Applied page is the trusted count. The local number is
  // shown beside it, and any difference is a warning, never a silent fix.
  const linkedin = linkedinCountView();
  const applied = linkedin.snapshot ? linkedin.snapshot.count : (counts.byStatus.applied ?? 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-card px-4 py-3">
          <p className="text-caption text-muted-foreground">Open</p>
          <p className="numeral text-heading leading-tight">{counts.total}</p>
        </div>
        <div className="rounded-2xl bg-card px-4 py-3">
          <p className="text-caption text-muted-foreground">Applied</p>
          <p className="numeral text-heading leading-tight">{applied}</p>
        </div>
      </div>

      {linkedin.snapshot && linkedin.drift !== null && linkedin.drift !== 0 && (
        <p className="rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-label text-[var(--warn-ink)]">
          LinkedIn shows {linkedin.snapshot.count} applied. This portal has {linkedin.localSubmitted} recorded.
          {" "}The difference is {Math.abs(linkedin.drift)}.
        </p>
      )}

      <nav aria-label="Job sources" className="flex flex-wrap gap-1.5">
        {[
          ["", "All"],
          ["linkedin", "LinkedIn"],
          ["whatsapp", "WhatsApp"],
          ["company", "Company sites"],
          ["manual", "Manual"],
        ].map(([value, label]) => {
          const active = filters.source === value;
          const count = value ? laneCounts[value] ?? 0 : undefined;
          return (
            <Link
              key={value || "all"}
              href={laneHref(value)}
              aria-current={active ? "page" : undefined}
              className="rounded-full bg-card px-3 py-1 text-caption hover:bg-secondary aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground"
            >
              {label}
              {typeof count === "number" && <span className="ml-1.5 text-micro opacity-60">{count}</span>}
            </Link>
          );
        })}
      </nav>

      <form method="get" className="flex flex-wrap items-center gap-2" role="search">
        <Input
          name="q"
          defaultValue={filters.q}
          placeholder="Search remote, Java, title, company"
          className="h-9 w-full max-w-sm rounded-xl"
          aria-label="Search jobs"
        />
        {filters.source && <input type="hidden" name="source" value={filters.source} />}
        {view === "list" && <input type="hidden" name="view" value="list" />}
        <Input
          name="company"
          defaultValue={filters.company}
          placeholder="Company"
          className="h-9 w-36 rounded-xl"
          aria-label="Company"
        />
        <SelectField name="status" defaultValue={filters.status} aria-label="Status">
          <option value="">All statuses</option>
          {JOB_STATUSES.map((status) => (
            <option key={status} value={status}>
              {status} ({facets.status[status] ?? 0})
            </option>
          ))}
        </SelectField>
        <SelectField name="archived" defaultValue={filters.archived} aria-label="Archive">
          <option value="false">Active</option>
          <option value="true">Archive</option>
          <option value="all">Everything</option>
        </SelectField>
        <button type="submit" className="h-9 rounded-full bg-secondary px-4 text-label font-medium">
          Filter
        </button>
        <Link href="/jobs" className="px-2 text-label text-muted-foreground hover:text-foreground">
          Reset
        </Link>
        <span className="ml-auto flex items-center gap-3">
          <span className="text-caption text-muted-foreground">{total} jobs</span>
          <JobsView view={view} />
          <RunStart
            keywords={keywords}
            negatives={negatives}
            defaults={{ maxPerRun: settings.limits.maxPerRun, maxPerDay: settings.limits.maxPerDay }}
            preflightReady={preflight.status === "ready"}
          />
          <JobCreate />
        </span>
      </form>

      {filters.company && (
        <div className="flex flex-wrap items-center gap-2 text-label">
          <span className="rounded-full bg-secondary px-3 py-1">{filters.company}</span>
          <Link href="/jobs" className="text-caption text-muted-foreground hover:text-foreground">
            Clear
          </Link>
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl bg-card px-5 py-8">
          <Inbox className="size-6 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 text-title font-semibold">{total === 0 ? "No jobs here" : "No jobs match these filters"}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/automation"
              className="inline-flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-label font-medium text-primary-foreground"
            >
              <Plus className="size-4" aria-hidden="true" />
              Automation
            </Link>
            <Link href="/jobs?archived=all" className="inline-flex h-9 items-center rounded-full bg-secondary px-4 text-label">
              Show archive
            </Link>
          </div>
        </div>
      ) : view === "cards" ? (
        <ul className="grid gap-3 lg:grid-cols-2">
          {items.map((job) => (
            <li key={job.id} className="flex min-w-0 flex-col gap-3 rounded-2xl bg-card px-5 py-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <Link href={`/jobs/${job.id}`} className="flex items-center gap-2 text-body font-semibold hover:underline">
                    {job.status === "applied" && (
                      <CheckCircle2 className="size-4 shrink-0 text-[var(--good-ink)]" aria-label="Applied" />
                    )}
                    <span className="min-w-0 truncate">{job.title || job.id}</span>
                  </Link>
                  <p className="truncate text-caption text-muted-foreground">
                    {[job.company, job.location].filter(Boolean).join(", ") || "No company yet"}
                  </p>
                </div>
                <StatusDot tone={toneForStatus(job.status)}>{job.status}</StatusDot>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-secondary px-2 py-0.5 text-micro capitalize text-muted-foreground">
                  {job.source}
                </span>
                {job.email && (
                  <span className="break-all rounded-full bg-secondary px-2 py-0.5 font-mono text-micro text-muted-foreground">
                    {job.email}
                  </span>
                )}
                {mode === "ai" && <FitBadge score={job.fit.score} verdict={job.fit.verdict} />}
              </div>

              {job.description && (
                <p className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words text-label text-muted-foreground">
                  {job.description}
                </p>
              )}

              <div className="mt-auto flex flex-wrap items-center gap-2">
                {job.url ? (
                  <a
                    href={job.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3 py-1.5 text-caption font-medium text-background hover:opacity-90"
                  >
                    View posting
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                ) : null}
                <Link
                  href={`/jobs/${job.id}`}
                  className="rounded-lg bg-secondary px-3 py-1.5 text-caption font-medium hover:opacity-90"
                >
                  Details
                </Link>
                <span className="ml-auto">
                  <JobRowActions job={job} />
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="space-y-1">
          {items.map((job) => (
            <li key={job.id} className="group relative">
              <Link
                href={`/jobs/${job.id}`}
                className="grid gap-x-4 gap-y-1 rounded-2xl py-3 pl-4 pr-36 hover:bg-card sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-center"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-2 truncate text-body font-medium">
                    {job.status === "applied" && (
                      <CheckCircle2 className="size-4 shrink-0 text-[var(--good-ink)]" aria-label="Applied" />
                    )}
                    <span className="truncate">{job.title || job.id}</span>
                  </p>
                  <p className="truncate text-label text-muted-foreground">
                    {[job.company, job.location].filter(Boolean).join(", ") || "No company yet"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-secondary px-2 py-0.5 text-micro capitalize text-muted-foreground">
                    {job.source}
                  </span>
                  {job.email && <span className="break-all font-mono text-micro">{job.email}</span>}
                  {mode === "ai" && <FitBadge score={job.fit.score} verdict={job.fit.verdict} />}
                </div>
                <div className="flex items-center gap-3 sm:justify-end">
                  <StatusDot tone={toneForStatus(job.status)}>{job.status}</StatusDot>
                  {job.url && (
                    <a
                      href={job.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      aria-label="View posting"
                      className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
                    >
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </Link>
              <div className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xl bg-background/80 backdrop-blur-sm">
                <JobRowActions job={job} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
