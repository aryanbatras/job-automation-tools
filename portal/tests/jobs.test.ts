import { describe, expect, it } from "vitest";
import {
  companySummaries,
  deleteJob,
  extractRequirements,
  getJob,
  listJobs,
  parseJobUrl,
  patchJob,
  queueJob,
  trackJob,
  upsertJob,
} from "@/lib/server/jobs";
import { StoreError } from "@/lib/server/store";

const LINKEDIN = "https://www.linkedin.com/jobs/view/4000000001/";

function reason(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    return error instanceof StoreError ? error.reason : "not_a_store_error";
  }
  return "no_error";
}

describe("job url parsing", () => {
  it("canonicalizes a LinkedIn job url", () => {
    expect(parseJobUrl("https://linkedin.com/jobs/view/4000000001?trk=x")).toEqual({
      source: "linkedin",
      sourceJobId: "4000000001",
      url: "https://www.linkedin.com/jobs/view/4000000001/",
      id: "linkedin-4000000001",
    });
  });

  it("rejects lookalike hosts", () => {
    expect(reason(() => parseJobUrl("https://linkedin.com.evil.example/jobs/view/1"))).toBe("lookalike_host");
  });

  it("rejects a LinkedIn url without a job id", () => {
    expect(reason(() => parseJobUrl("https://www.linkedin.com/jobs/search/"))).toBe("linkedin_job_id_missing");
  });

  it("rejects a non-http url", () => {
    expect(reason(() => parseJobUrl("javascript:alert(1)"))).toBe("invalid_url");
  });

  it("gives the same non-LinkedIn url the same id", () => {
    const first = parseJobUrl("https://jobs.ashbyhq.com/acme/123");
    const second = parseJobUrl("https://jobs.ashbyhq.com/acme/123");
    expect(first.id).toBe(second.id);
    expect(first.source).toBe("company");
  });
});

describe("job store", () => {
  it("upserts by url instead of duplicating", () => {
    const created = upsertJob({ url: LINKEDIN, title: "Backend Engineer", company: "Acme" });
    expect(created.created).toBe(true);
    const updated = upsertJob({ url: LINKEDIN, title: "Backend Engineer II" });
    expect(updated.created).toBe(false);
    expect(updated.job.title).toBe("Backend Engineer II");
    expect(listJobs({ q: "Backend Engineer" }).total).toBe(1);
  });

  it("refuses a transition the state machine does not allow", () => {
    const { job } = upsertJob({ url: "https://www.linkedin.com/jobs/view/4000000002/", title: "Skipped" });
    patchJob(job.id, { status: "skipped" });
    expect(reason(() => patchJob(job.id, { status: "applied" }))).toBe("invalid_transition");
  });

  it("requires an override to queue a job the model marked skip", () => {
    const { job } = upsertJob({
      url: "https://www.linkedin.com/jobs/view/4000000003/",
      title: "Skip me",
      fit: { verdict: "skip", score: 10 },
    });
    expect(reason(() => queueJob(job.id))).toBe("fit_skip_requires_override");
    expect(queueJob(job.id, true).status).toBe("queued");
  });

  it("records the first run and the skip reason", () => {
    const { job } = upsertJob({
      url: "https://www.linkedin.com/jobs/view/4000000005/",
      title: "Seen once",
      runId: "run-1",
      fit: { verdict: "skip", reasons: ["needs 3 years"] },
    });
    expect(job.firstSeenRunId).toBe("run-1");
    expect(job.skipReason).toBe("needs 3 years");
  });

  it("keeps a decided job out of the unseen list", () => {
    upsertJob({ url: "https://www.linkedin.com/jobs/view/4000000006/", title: "Fresh job" });
    const { job } = upsertJob({ url: "https://www.linkedin.com/jobs/view/4000000007/", title: "Old decision" });
    patchJob(job.id, { status: "skipped", skipReason: "not remote" });
    const unseen = listJobs({ unseen: true, limit: 200 }).items.map((item) => item.id);
    expect(unseen).toContain("linkedin-4000000006");
    expect(unseen).not.toContain("linkedin-4000000007");
  });

  it("keeps a job that already has an application", () => {
    const { job } = upsertJob({ url: "https://www.linkedin.com/jobs/view/4000000004/", title: "Applied" });
    patchJob(job.id, { applicationId: "4000000004" });
    expect(reason(() => deleteJob(job.id))).toBe("job_has_application");
    expect(getJob(job.id).applicationId).toBe("4000000004");
  });
});

describe("job tracker", () => {
  it("hides archived jobs from the default list and shows them on request", () => {
    const { job } = upsertJob({ url: "https://www.linkedin.com/jobs/view/4000000011/", title: "Tracked" });
    const liked = upsertJob({ url: "https://www.linkedin.com/jobs/view/4000000012/", title: "Soon archived" });
    expect(liked.job.archivedAt).toBeNull();
    const archived = trackJob(liked.job.id, "archive");
    expect(archived.archivedAt).toBeTruthy();
    expect(getJob(job.id).archivedAt).toBeNull();
    expect(listJobs({ q: "Soon archived" }).total).toBe(0);
    expect(listJobs({ q: "Soon archived", archived: "true" }).total).toBe(1);
    expect(trackJob(liked.job.id, "unarchive").archivedAt).toBeNull();
  });

  it("moves a rejected job to the archive and records the outcome", () => {
    const { job } = upsertJob({ url: "https://www.linkedin.com/jobs/view/4000000013/", title: "Rejected" });
    const next = trackJob(job.id, "rejected");
    expect(next.outcome).toBe("rejected");
    expect(next.archivedAt).toBeTruthy();
    expect(next.status).toBe("applied");
  });

  it("aggregates companies from jobs without a second registry", () => {
    upsertJob({ url: "https://acme.test/jobs/1", title: "One", company: "Aggregate Co" });
    upsertJob({ url: "https://acme.test/jobs/2", title: "Two", company: "Aggregate Co" });
    const entry = companySummaries().find((company) => company.name === "Aggregate Co");
    expect(entry?.jobs).toBe(2);
    expect(entry?.sources).toContain("manual");
  });

  it("extracts requirement lines deterministically", () => {
    const requirements = extractRequirements(
      "About the role\n\nRequirements:\n- TypeScript and Node.js\n- Five years of API experience\n- Bachelor degree",
    );
    expect(requirements).toContain("TypeScript and Node.js");
    expect(requirements).toContain("Five years of API experience");
  });
});
