import Link from "next/link";
import { Briefcase, Globe } from "lucide-react";
import { getCompany, isSupported } from "@/lib/server/companies";
import { jobsForCompany, listJobs } from "@/lib/server/jobs";
import { CompanyActions } from "@/components/company-actions";
import { CompanySettings } from "@/components/company-settings";
import { StatusDot, toneForStatus } from "@/components/status-dot";
import { StoreError } from "@/lib/server/store";

export const dynamic = "force-dynamic";

function hostOf(url: string): string | null {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return /linkedin\.com$|indeed\.com$|wellfound\.com$|naukri\.com$/.test(host) ? null : host;
  } catch {
    return null;
  }
}

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let company = null;
  try {
    company = getCompany(id);
  } catch (error) {
    // 400 means the segment is a company name, not a record id.
    if (!(error instanceof StoreError) || (error.status !== 404 && error.status !== 400)) throw error;
  }

  // A company can exist only as a name parsed from jobs. It still gets a page:
  // the site and careers links come from its own job URLs.
  const name = company?.name ?? decodeURIComponent(id);
  const jobs = company ? jobsForCompany(company.id) : listJobs({ company: name, archived: "all", limit: 200 }).items;
  const supported = company ? isSupported(company.ats) : false;
  const applied = jobs.filter((job) => job.status === "applied").length;
  const open = jobs.filter((job) => !job.archivedAt && job.status !== "applied").length;
  const ownHosts = jobs.map((job) => hostOf(job.url ?? "")).filter((host): host is string => Boolean(host));
  const host = ownHosts[0] ?? null;
  const website = company?.domain
    ? company.domain.startsWith("http")
      ? company.domain
      : `https://${company.domain.replace(/^www\./, "")}`
    : host
      ? `https://${host}`
      : null;
  const careers = company?.careersUrl || jobs.find((job) => /careers|jobs/i.test(job.url ?? "") && hostOf(job.url ?? ""))?.url || null;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-card px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-heading leading-tight">{name}</h2>
            <p className="mt-1 text-caption text-muted-foreground">
              {open} open, {applied} applied
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {website && (
                <a
                  href={website}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-secondary px-3 text-label font-medium"
                >
                  <Globe className="size-3.5" aria-hidden="true" />
                  Website
                </a>
              )}
              {careers && (
                <a
                  href={careers}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-secondary px-3 text-label font-medium"
                >
                  <Briefcase className="size-3.5" aria-hidden="true" />
                  Careers page
                </a>
              )}
              <Link
                href={`/jobs?company=${encodeURIComponent(name)}`}
                className="inline-flex h-8 items-center rounded-full bg-secondary px-3 text-label font-medium"
              >
                All jobs
              </Link>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CompanySettings
              id={company?.id ?? null}
              name={name}
              careersUrl={company?.careersUrl ?? careers ?? ""}
              notes={company?.notes ?? ""}
            />
            {company && <CompanyActions id={company.id} enabled={company.enabled} />}
          </div>
        </div>
        {company && (
          <p className="mt-3 flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
            <span className="rounded-full bg-secondary px-2 py-0.5 text-micro uppercase">{company.ats}</span>
            <StatusDot tone={supported ? "good" : "warn"}>{supported ? "Supported" : "Manual"}</StatusDot>
          </p>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-label font-semibold text-muted-foreground">Jobs</h3>
        {jobs.length === 0 ? (
          <p className="rounded-2xl bg-card px-5 py-4 text-label text-muted-foreground">No jobs at this company.</p>
        ) : (
          <ul className="space-y-1">
            {jobs.map((job) => (
              <li key={job.id}>
                <Link
                  href={`/jobs/${job.id}`}
                  className="grid gap-x-4 gap-y-1 rounded-2xl px-4 py-3 hover:bg-card sm:grid-cols-[minmax(0,2fr)_auto] sm:items-center"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-label font-medium">{job.title || job.id}</span>
                    <span className="block truncate text-caption text-muted-foreground">
                      {[job.location, job.source].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  <StatusDot tone={toneForStatus(job.status)}>{job.status}</StatusDot>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
