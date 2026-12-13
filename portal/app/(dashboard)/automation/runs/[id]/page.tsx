import Link from "next/link";
import { notFound } from "next/navigation";
import { getRun } from "@/lib/server/runs";
import { getApplication } from "@/lib/server/applications";
import { nextSearchStep } from "@/lib/server/cursors";
import { failuresForRun } from "@/lib/server/failures";
import { jobsForRun } from "@/lib/server/jobs";
import { messagesForRun } from "@/lib/server/whatsapp";
import { BackButton } from "@/components/back-button";
import { CopyEmails } from "@/components/copy-emails";
import { RunActions } from "@/components/run-actions";
import { RunLive } from "@/components/run-live";
import { RunTimeline } from "@/components/run-timeline";
import { Stat, StatStrip } from "@/components/stat";
import { StatusDot, toneForStatus } from "@/components/status-dot";
import { StoreError } from "@/lib/server/store";
import { formatRelative } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let run;
  try {
    run = getRun(id);
  } catch (error) {
    if (error instanceof StoreError && error.status === 404) notFound();
    throw error;
  }
  const application = run.config.applicationId ? getApplication(run.config.applicationId) : null;
  const resumable = ["paused", "awaiting_approval", "interrupted"].includes(run.status);
  // A posting with a contact email comes first and is the reason to copy the list.
  const runJobs = jobsForRun(run.id).sort(
    (left, right) => Number(Boolean(right.email)) - Number(Boolean(left.email)),
  );
  const runEmails = [...new Set(runJobs.map((job) => job.email).filter(Boolean))];
  const failure = failuresForRun(run.id)[0] ?? null;
  const runMessages = run.mode === "whatsapp" ? messagesForRun(run) : [];
  let savedStep: { keyword: string | null; page: number; seen: number; exhausted: boolean } | null = null;
  if (run.mode === "scrape") {
    try {
      const step = nextSearchStep(run.id);
      savedStep = { keyword: step.keyword, page: step.page, seen: step.skipIds.length, exhausted: step.exhausted };
    } catch {
      savedStep = null;
    }
  }

  return (
    <div className="space-y-6">
      <BackButton fallback="/automation/runs" />
      <RunLive id={run.id} />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusDot tone={toneForStatus(run.status)}>{run.status.replaceAll("_", " ")}</StatusDot>
            <span className="rounded-full bg-secondary px-2 py-0.5 font-mono text-micro text-muted-foreground">
              {run.kind} · {run.mode}
            </span>
            {run.authorized && (
              <span className="rounded-full bg-[var(--highlight-soft)] px-2 py-0.5 font-mono text-micro text-[var(--highlight-ink)]">
                authorized
              </span>
            )}
          </div>
          <h2 className="mt-2 font-mono text-title">{run.id}</h2>
          <p className="mt-1 text-label text-muted-foreground">
            Started {run.startedAt ? formatRelative(run.startedAt) : "—"} · updated {formatRelative(run.updatedAt)}
          </p>
        </div>
        <RunActions
          id={run.id}
          status={run.status}
          mode={run.mode}
          applicationId={run.config.applicationId}
          resumable={resumable}
        />
      </div>

      {(run.error || run.status === "awaiting_approval") && (
        <div className="rounded-2xl bg-[var(--warn-soft)] px-5 py-4 text-[var(--warn-ink)]">
          <p className="text-title font-semibold">
            {run.status === "awaiting_approval" ? "Waiting for your approval" : run.error?.reason.replaceAll("_", " ")}
          </p>
          <p className="mt-1 text-label">
            {run.error?.message ||
              "The agent stopped at the review step. Open the application, check every answer, then approve and submit."}
          </p>
          {failure && (
            <div className="mt-2 space-y-0.5 text-label">
              {failure.fieldLabel && <p>Field: {failure.fieldLabel}</p>}
              {failure.errorText && <p>Message: {failure.errorText}</p>}
              <p className="opacity-80">
                Saved in the failure notebook. Fix the answer or the task, then resume from the same job and step.
              </p>
              <a href={`/api/runs/${run.id}/introspect`} className="underline">
                Open introspect
              </a>
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-4 text-label font-medium">
            {run.current?.jobId && (
              <Link href={`/jobs/linkedin-${run.current.jobId}`} className="underline">
                Open job
              </Link>
            )}
            {application && (
              <Link href={`/applications/${application.id}`} className="underline">
                Open application
              </Link>
            )}
          </div>
        </div>
      )}

      <StatStrip>
        {["scrape", "posts", "whatsapp"].includes(run.mode) ? (
          <>
            <Stat label="Jobs found" value={runJobs.length} />
            {run.mode === "whatsapp" && <Stat label="Channels" value={run.config.channels.length || "all"} />}
          </>
        ) : (
          <>
            <Stat label="Reviewed" value={run.counts.reviewed} />
            <Stat label="Attempted" value={run.counts.attempted} />
            <Stat label="Submitted" value={run.counts.submitted} />
            <Stat label="Unverified" value={run.counts.unverified} />
          </>
        )}
      </StatStrip>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="rounded-2xl bg-card px-5 py-4">
          <div className="flex items-baseline justify-between">
            <h3 className="text-title font-semibold">Timeline</h3>
            <a href={`/api/runs/${run.id}/log`} className="text-label text-primary" download>
              Raw log
            </a>
          </div>
          <RunTimeline events={run.events} status={run.status} />
        </section>

        <div className="space-y-4">
          {["scrape", "posts"].includes(run.mode) && (
            <details className="rounded-2xl bg-card px-5 py-4">
              <summary className="cursor-pointer text-label font-medium text-muted-foreground">
                Cursor · keyword {run.cursor.keywordIndex} · page {run.cursor.pageIndex}
                {savedStep ? ` · ${savedStep.seen} seen` : ""}
                {savedStep?.exhausted ? " · exhausted" : ""}
              </summary>
              {savedStep && (
                <p className="mt-2 text-caption text-muted-foreground">
                  Saved: {savedStep.keyword ?? "no keyword"} · page {savedStep.page}
                </p>
              )}
              <dl className="mt-2 space-y-1 text-label">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Keyword</dt>
                  <dd className="font-mono">{run.cursor.keywordIndex}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Page</dt>
                  <dd className="font-mono">{run.cursor.pageIndex}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Job</dt>
                  <dd className="truncate font-mono">{run.current?.jobId ?? run.cursor.jobId ?? "—"}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Candidates</dt>
                  <dd className="font-mono">{run.counts.candidates}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Skipped</dt>
                  <dd className="font-mono">{run.counts.skipped}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Failed</dt>
                  <dd className="font-mono">{run.counts.failed}</dd>
                </div>
              </dl>
            </details>
          )}

          <details className="rounded-2xl bg-card px-5 py-4">
            <summary className="cursor-pointer text-label font-medium text-muted-foreground">
              Config · {run.agent.name} · cap {run.config.maxJobs}
            </summary>
            <dl className="mt-2 space-y-1 text-label">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Cap</dt>
                <dd className="font-mono">{run.config.maxJobs} jobs</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Pages</dt>
                <dd className="font-mono">{run.config.maxPages}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Agent</dt>
                <dd className="font-mono">{run.agent.name}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Session</dt>
                <dd className="truncate font-mono">{run.agent.sessionId ?? "—"}</dd>
              </div>
              {run.authorization && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Authorized</dt>
                  <dd className="font-mono">{run.authorization.maxApplications}</dd>
                </div>
              )}
            </dl>
            {run.mode === "whatsapp" && (
              <p className="mt-2 text-caption text-muted-foreground">
                Channels: {run.config.channels.join(", ") || "all"}
                {run.config.filters.length ? ` · keeps ${run.config.filters.join(", ")}` : ""}
              </p>
            )}
            {run.config.keywords.length > 0 && (
              <p className="mt-2 text-caption text-muted-foreground">{run.config.keywords.join(", ")}</p>
            )}
          </details>
        </div>
      </div>

      {run.mode === "whatsapp" && (
        <section aria-labelledby="run-messages" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="run-messages" className="text-title font-semibold">
              Messages from this run
            </h3>
            <span className="text-caption text-muted-foreground">
              {runMessages.length} message{runMessages.length === 1 ? "" : "s"}
            </span>
          </div>
          {runMessages.length === 0 ? (
            <p className="rounded-2xl bg-card px-5 py-4 text-label text-muted-foreground">
              This read stored no messages. Check the timeline for the reason, or open WhatsApp and read again.
            </p>
          ) : (
            <ul className="space-y-2">
              {runMessages.map((message) => (
                <li key={message.id} className="min-w-0 overflow-hidden rounded-2xl bg-card px-5 py-4">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-label font-medium">{message.sender || "Unknown sender"}</span>
                    <Link href={`/whatsapp/messages?channel=${encodeURIComponent(message.channel)}`} className="text-caption text-primary">
                      {message.channel}
                    </Link>
                    <span className="text-caption text-muted-foreground">{formatRelative(message.at)}</span>
                    {message.links.length > 0 && (
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-caption">
                        {message.links.length} link{message.links.length === 1 ? "" : "s"}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 max-w-prose whitespace-pre-wrap break-words text-label">{message.text}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section aria-labelledby="run-jobs" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="run-jobs" className="text-title font-semibold">
            Jobs from this run
          </h3>
          <div className="flex items-center gap-2">
            <span className="text-caption text-muted-foreground">
              {runJobs.length} job{runJobs.length === 1 ? "" : "s"}
            </span>
            <CopyEmails emails={runEmails} />
          </div>
        </div>
        {runJobs.length === 0 ? (
          <p className="rounded-2xl bg-card px-5 py-4 text-label text-muted-foreground">
            No jobs are linked to this run yet. A WhatsApp collect run adds each new job link here.
          </p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {runJobs.map((job) => (
              <li key={job.id} className="min-w-0 rounded-2xl bg-card px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <Link href={`/jobs/${job.id}`} className="min-w-0 flex-1 truncate text-body font-medium hover:underline">
                    {job.title || job.id}
                  </Link>
                  <StatusDot>{job.status}</StatusDot>
                </div>
                <p className="mt-0.5 truncate text-caption text-muted-foreground">
                  {[job.company, job.location].filter(Boolean).join(" · ") || job.source}
                </p>
                {job.email && <p className="mt-1 break-all font-mono text-caption">{job.email}</p>}
                {job.preview && (
                  <p className="mt-2 line-clamp-2 break-words text-caption text-muted-foreground">{job.preview}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {run.results.length > 0 && (
        <details className="rounded-2xl bg-card px-5 py-4">
          <summary className="cursor-pointer text-label font-medium text-muted-foreground">
            Run result records · {run.results.length}
          </summary>
          <ul className="mt-2 space-y-1">
            {run.results.map((result, index) => (
              <li key={index} className="break-all rounded-xl bg-secondary px-3 py-2 font-mono text-caption text-muted-foreground">
                {JSON.stringify(result).slice(0, 400)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
