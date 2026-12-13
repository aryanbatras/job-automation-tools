import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, ExternalLink } from "lucide-react";
import { extractRequirements, getJob } from "@/lib/server/jobs";
import { getApplication } from "@/lib/server/applications";
import { tryGetRun } from "@/lib/server/runs";
import { createEmailDraft, listEmailDrafts, publicEmailConfig, resumeAttachment } from "@/lib/server/email";
import { listEmailQueue } from "@/lib/server/email-queue";
import { listEmailTemplates } from "@/lib/server/email-templates";
import { playwrightConfigured } from "@/lib/server/system";
import { BackButton } from "@/components/back-button";
import { JobApply } from "@/components/job-apply";
import { JobEmail } from "@/components/job-email";
import { JobRowActions } from "@/components/job-row-actions";
import { JobTrackerMenu } from "@/components/job-tracker-menu";
import { FitBadge } from "@/components/empty-state";
import { StatusDot, toneForStatus } from "@/components/status-dot";
import { StoreError } from "@/lib/server/store";
import { formatRelative } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let job;
  try {
    job = getJob(id);
  } catch (error) {
    if (error instanceof StoreError && error.status === 404) notFound();
    throw error;
  }

  let application = null;
  if (job.applicationId) {
    try {
      application = getApplication(job.applicationId);
    } catch {
      application = null;
    }
  }
  const run = job.runId ? tryGetRun(job.runId) : null;
  const requirements = extractRequirements(job.description);
  let drafts = listEmailDrafts().filter((draft) => draft.jobId === job.id);
  if (drafts.length === 0) {
    try {
      createEmailDraft({ jobId: job.id });
      drafts = listEmailDrafts().filter((draft) => draft.jobId === job.id);
    } catch {
      // No recipient yet: the inline panel asks for one.
    }
  }
  const queue = Object.fromEntries(listEmailQueue().map((item) => [item.draftId, { status: item.status, error: item.error }]));
  const config = publicEmailConfig();
  const templates = listEmailTemplates().map((template) => ({ id: template.id, name: template.name }));
  const resume = resumeAttachment();
  const applied = job.status === "applied";

  return (
    <div className="space-y-6">
      <BackButton fallback="/jobs" />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusDot tone={toneForStatus(job.status)}>{job.status.replaceAll("_", " ")}</StatusDot>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-micro capitalize text-muted-foreground">
              {job.source}
            </span>
            {job.archivedAt && <span className="rounded-full bg-[var(--bad-soft)] px-2 py-0.5 text-micro text-[var(--bad-ink)]">Archived</span>}
            {job.followUpAt && (
              <span className="rounded-full bg-[var(--highlight-soft)] px-2 py-0.5 text-micro text-[var(--highlight-ink)]">
                Follow-up
              </span>
            )}
            {job.outcome !== "none" && (
              <span className="rounded-full bg-secondary px-2 py-0.5 text-micro capitalize text-muted-foreground">{job.outcome}</span>
            )}
            {job.easyApply && (
              <span className="rounded-full bg-[var(--highlight-soft)] px-2 py-0.5 text-micro text-[var(--highlight-ink)]">
                Easy apply
              </span>
            )}
          </div>
          <h2 className="mt-2 flex items-center gap-2 text-heading leading-tight">
            {applied && <CheckCircle2 className="size-6 shrink-0 text-[var(--good-ink)]" aria-hidden="true" />}
            {job.title || job.id}
          </h2>
          <p className="mt-1 text-lead text-muted-foreground">
            {[job.company, job.location, job.workplace !== "unknown" ? job.workplace : ""]
              .filter(Boolean)
              .join(", ")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <JobApply
            id={job.id}
            url={job.url}
            source={job.source}
            easyApply={job.easyApply}
            status={job.status}
            aiAvailable={playwrightConfigured()}
          />
          <JobTrackerMenu
            id={job.id}
            status={job.status}
            outcome={job.outcome}
            followUpAt={job.followUpAt}
            archivedAt={job.archivedAt}
          />
          <JobRowActions job={{ ...job, notes: job.notes }} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {requirements.length > 0 && (
            <section className="rounded-2xl bg-card px-6 py-5">
              <h3 className="text-title font-semibold">Requirements</h3>
              <p className="mt-1 text-caption text-muted-foreground">
                Parsed deterministically from the stored listing. No model call.
              </p>
              <ul className="mt-3 space-y-1.5 text-body">
                {requirements.map((requirement) => (
                  <li key={requirement}>{requirement}</li>
                ))}
              </ul>
            </section>
          )}

          <section className="rounded-2xl bg-card px-6 py-5">
            <h3 className="text-title font-semibold">Description</h3>
            <p className="mt-3 max-w-prose whitespace-pre-wrap text-body leading-relaxed">
              {job.description || "No description stored yet. A review run fetches the full listing before it fills a form."}
            </p>
          </section>

          <details className="group rounded-2xl bg-card px-6 py-5">
            <summary className="cursor-pointer text-title font-semibold marker:content-none">
              Raw parsed job
              <span className="ml-2 text-caption font-normal text-muted-foreground">
                open if something parsed wrong
              </span>
            </summary>
            <pre className="mt-3 max-h-[32rem] overflow-auto rounded-xl bg-secondary px-4 py-3 font-mono text-caption">
              {JSON.stringify(job, null, 2)}
            </pre>
          </details>
        </div>

        <div className="space-y-4">
          <section className="rounded-2xl bg-card px-5 py-4">
            <h3 className="text-title font-semibold">Source</h3>
            <dl className="mt-2 space-y-2 text-label">
              <div>
                <dt className="text-caption text-muted-foreground">Came from</dt>
                <dd className="font-medium capitalize">{job.source}</dd>
              </div>
              <div>
                <dt className="text-caption text-muted-foreground">Source id</dt>
                <dd className="break-all font-mono text-caption">{job.sourceJobId || "—"}</dd>
              </div>
              <div>
                <dt className="text-caption text-muted-foreground">Listing</dt>
                <dd>
                  {job.url ? (
                    <a href={job.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all text-primary">
                      Open listing
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </a>
                  ) : (
                    "None"
                  )}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-2xl bg-card px-5 py-4">
            <h3 className="text-title font-semibold">Fit</h3>
            <div className="mt-2">
              <FitBadge score={job.fit.score} verdict={job.fit.verdict} />
            </div>
            {job.fit.reasons.length > 0 && (
              <ul className="mt-3 space-y-1 text-label">
                {job.fit.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            )}
            {job.fit.gaps.length > 0 && (
              <>
                <p className="mt-4 text-caption text-muted-foreground">Gaps</p>
                <ul className="mt-1 space-y-1 text-label text-muted-foreground">
                  {job.fit.gaps.map((gap) => (
                    <li key={gap}>{gap}</li>
                  ))}
                </ul>
              </>
            )}
            {job.fit.redFlags.length > 0 && (
              <>
                <p className="mt-4 text-caption text-[var(--bad-ink)]">Red flags</p>
                <ul className="mt-1 space-y-1 text-label text-[var(--bad-ink)]">
                  {job.fit.redFlags.map((flag) => (
                    <li key={flag}>{flag}</li>
                  ))}
                </ul>
              </>
            )}
          </section>

          {(application || run) && (
            <section className="rounded-2xl bg-card px-5 py-4 text-label">
              <h3 className="text-title font-semibold">Application</h3>
              {application ? (
                <dl className="mt-2 space-y-2">
                  <div>
                    <dt className="text-caption text-muted-foreground">Result</dt>
                    <dd>{application.result.replaceAll("_", " ")}</dd>
                  </div>
                  <div>
                    <dt className="text-caption text-muted-foreground">When</dt>
                    <dd>{formatRelative(application.when)}</dd>
                  </div>
                  {application.evidence && (
                    <div>
                      <dt className="text-caption text-muted-foreground">Evidence</dt>
                      <dd className="break-words text-muted-foreground">{application.evidence}</dd>
                    </div>
                  )}
                  {application.gaps.length > 0 && (
                    <div>
                      <dt className="text-caption text-muted-foreground">Gaps</dt>
                      <dd className="text-[var(--bad-ink)]">{application.gaps.join(", ")}</dd>
                    </div>
                  )}
                </dl>
              ) : (
                <p className="mt-2 text-muted-foreground">No application record.</p>
              )}
              {run && (
                <p className="mt-3">
                  <Link href={`/automation/runs/${run.id}`} className="text-primary">
                    {run.mode} run · {run.status.replaceAll("_", " ")}
                  </Link>
                </p>
              )}
            </section>
          )}

          {job.notes && (
            <section className="rounded-2xl bg-[var(--highlight-soft)] px-5 py-4">
              <h3 className="text-title font-semibold text-[var(--highlight-ink)]">Notes</h3>
              <p className="mt-2 whitespace-pre-wrap text-label text-[var(--highlight-ink)]">{job.notes}</p>
            </section>
          )}
        </div>
      </div>

      <JobEmail
        jobId={job.id}
        drafts={drafts}
        queue={queue}
        config={config}
        templates={templates}
        resume={resume}
      />
    </div>
  );
}
