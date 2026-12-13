import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  dataPath,
  ensureDir,
  isoNow,
  JOB_ID,
  readJson,
  StoreError,
  text,
  writeJsonAtomic,
} from "./store";

export type JobSource = "linkedin" | "company" | "whatsapp" | "manual";
export type JobStatus = "discovered" | "reviewing" | "queued" | "skipped" | "applying" | "applied" | "failed" | "manual";
export type FitVerdict = "apply" | "skip" | "review";
export type JobOutcome = "none" | "rejected" | "interview" | "offer";
export const JOB_SOURCES: JobSource[] = ["linkedin", "company", "whatsapp", "manual"];
export const JOB_OUTCOMES: JobOutcome[] = ["none", "rejected", "interview", "offer"];

export interface Fit {
  score: number | null;
  verdict: FitVerdict;
  reasons: string[];
  gaps: string[];
  redFlags: string[];
  model?: string | null;
  scoredAt?: string | null;
}

export interface Job {
  version: 1;
  id: string;
  source: JobSource;
  sourceJobId: string;
  url: string;
  title: string;
  company: string;
  location: string;
  workplace: "remote" | "hybrid" | "onsite" | "unknown";
  employmentType: string;
  postedAt: string;
  easyApply: boolean;
  description: string;
  descriptionFetchedAt: string | null;
  fit: Fit;
  status: JobStatus;
  outcome: JobOutcome;
  followUpAt: string | null;
  archivedAt: string | null;
  runId: string | null;
  firstSeenRunId: string | null;
  skipReason: string | null;
  applicationId: string | null;
  companyId: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

// Deterministic company lookup for scraped text. No model call: the same
// patterns run on every WhatsApp message and every stored job.
export function companyFromText(value: string): string {
  const notes = String(value ?? "");
  const explicit = notes.match(/^company(?:\s*name)?\s*[:\-]\s*(.+)$/im)?.[1];
  if (explicit) return explicit.replace(/\s+/g, " ").trim().slice(0, 80);
  const hiring = notes.match(
    /([A-Z][A-Za-z0-9&\-]*(?:\s+[A-Z][A-Za-z0-9&\-]*){0,4})\s+is\s+(?:hiring|looking)/,
  )?.[1];
  if (hiring) return hiring.replace(/\s+/g, " ").trim().slice(0, 80);
  const atCompany = notes.match(/\bat\s+([A-Z][A-Za-z0-9&\-]*(?:\s+[A-Z][A-Za-z0-9&\-]*){0,4})(?:[.,(\n]|$)/)?.[1];
  return atCompany ? atCompany.replace(/\s+/g, " ").trim().slice(0, 80) : "";
}

export const JOB_STATUSES: JobStatus[] = [
  "discovered",
  "reviewing",
  "queued",
  "skipped",
  "applying",
  "applied",
  "failed",
  "manual",
];

const TRANSITIONS: Record<JobStatus, JobStatus[]> = {
  discovered: ["reviewing", "queued", "skipped", "manual"],
  reviewing: ["queued", "skipped", "manual", "failed"],
  queued: ["reviewing", "applying", "skipped", "manual", "failed"],
  applying: ["applied", "failed", "queued"],
  applied: ["applied"],
  failed: ["queued", "skipped", "manual"],
  skipped: ["queued", "manual"],
  manual: ["queued", "skipped"],
};

const jobsDir = () => dataPath("jobs");
const jobFile = (id: string) => {
  if (!JOB_ID.test(id)) throw new StoreError(400, "invalid_job_id");
  return path.join(jobsDir(), `${id}.json`);
};

const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

export interface ParsedUrl {
  source: JobSource;
  sourceJobId: string;
  url: string;
  id: string;
}

const LINKEDIN_HOSTS = new Set(["linkedin.com", "www.linkedin.com"]);

export function parseJobUrl(raw: unknown): ParsedUrl {
  const value = String(raw ?? "").trim();
  if (!value) throw new StoreError(400, "url_required");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new StoreError(400, "invalid_url");
  }
  if (!["http:", "https:"].includes(url.protocol)) throw new StoreError(400, "invalid_url");

  const host = url.hostname.toLowerCase();
  if (host.includes("linkedin")) {
    if (!LINKEDIN_HOSTS.has(host)) throw new StoreError(400, "lookalike_host");
    if (url.pathname.startsWith("/jobs")) {
      const match = url.pathname.match(/\/jobs\/view\/(\d{1,20})\/?/);
      if (!match) throw new StoreError(400, "linkedin_job_id_missing");
      const sourceJobId = match[1];
      return {
        source: "linkedin",
        sourceJobId,
        url: `https://www.linkedin.com/jobs/view/${sourceJobId}/`,
        id: `linkedin-${sourceJobId}`,
      };
    }
    // A LinkedIn post can carry a job lead without a LinkedIn job id.
  }

  const digest = createHash("sha1").update(url.toString()).digest("hex").slice(0, 12);
  const name = slug(url.hostname.replace(/^www\./, ""));
  const source: JobSource = /wellfound|ashby|greenhouse|lever|workday|docs\.google\.com/.test(host) ? "company" : "manual";
  return {
    source,
    sourceJobId: `${name}-${digest}`,
    url: url.toString(),
    id: `${source}-${name}-${digest}`,
  };
}

function normalizeFit(input: unknown): Fit {
  const value = (input ?? {}) as Partial<Fit>;
  const score = typeof value.score === "number" && Number.isFinite(value.score) ? Math.max(0, Math.min(100, Math.round(value.score))) : null;
  const verdict: FitVerdict = value.verdict === "apply" || value.verdict === "skip" ? value.verdict : "review";
  const list = (items: unknown) =>
    Array.isArray(items) ? items.map((item) => text(item, 300)).filter(Boolean).slice(0, 20) : [];
  return {
    score,
    verdict,
    reasons: list(value.reasons),
    gaps: list(value.gaps),
    redFlags: list(value.redFlags),
    model: value.model ?? null,
    scoredAt: value.scoredAt ?? null,
  };
}

function shape(input: Record<string, unknown>, existing?: Job): Job {
  const parsed = input.url ? parseJobUrl(input.url) : null;
  const now = isoNow();
  const id = existing?.id ?? parsed?.id ?? (input.id ? String(input.id) : "");
  if (!JOB_ID.test(id)) throw new StoreError(400, "invalid_job_id");
  const source = (
    JOB_SOURCES.includes(input.source as JobSource)
      ? input.source
      : parsed?.source ?? existing?.source ?? "manual"
  ) as JobSource;
  const status = JOB_STATUSES.includes(input.status as JobStatus) ? (input.status as JobStatus) : existing?.status ?? "discovered";
  const outcome = JOB_OUTCOMES.includes(input.outcome as JobOutcome)
    ? (input.outcome as JobOutcome)
    : existing?.outcome ?? "none";
  const archivedAt =
    input.archivedAt === null
      ? null
      : typeof input.archivedAt === "string" && input.archivedAt
        ? input.archivedAt
        : existing?.archivedAt ?? null;
  const followUpAt =
    input.followUpAt === null
      ? null
      : typeof input.followUpAt === "string" && input.followUpAt
        ? input.followUpAt
        : existing?.followUpAt ?? null;
  return {
    version: 1,
    id,
    source,
    sourceJobId: text(parsed?.sourceJobId ?? input.sourceJobId ?? existing?.sourceJobId, 128),
    url: parsed?.url ?? existing?.url ?? "",
    title: text(input.title ?? existing?.title, 300),
    company: text(input.company ?? existing?.company, 200),
    location: text(input.location ?? existing?.location, 200),
    workplace: ["remote", "hybrid", "onsite"].includes(String(input.workplace))
      ? (input.workplace as Job["workplace"])
      : existing?.workplace ?? "unknown",
    employmentType: text(input.employmentType ?? existing?.employmentType, 60),
    postedAt: text(input.postedAt ?? existing?.postedAt, 40),
    easyApply: typeof input.easyApply === "boolean" ? input.easyApply : existing?.easyApply ?? false,
    description: String(input.description ?? existing?.description ?? "").slice(0, 60_000),
    descriptionFetchedAt: input.description
      ? now
      : existing?.descriptionFetchedAt ?? null,
    fit: normalizeFit(input.fit ?? existing?.fit),
    status,
    outcome,
    followUpAt,
    archivedAt,
    runId: (input.runId as string | null | undefined) ?? existing?.runId ?? null,
    firstSeenRunId:
      (input.firstSeenRunId as string | null | undefined)
      ?? existing?.firstSeenRunId
      ?? (typeof input.runId === "string" && input.runId ? input.runId : null),
    skipReason:
      (input.skipReason as string | null | undefined)
      ?? (normalizeFit(input.fit ?? existing?.fit).verdict === "skip"
        ? normalizeFit(input.fit ?? existing?.fit).reasons[0] ?? "fit_skip"
        : existing?.skipReason ?? null),
    applicationId: (input.applicationId as string | null | undefined) ?? existing?.applicationId ?? null,
    companyId: (input.companyId as string | null | undefined) ?? existing?.companyId ?? null,
    notes: String(input.notes ?? existing?.notes ?? "").slice(0, 8000),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}

export function getJob(id: string): Job {
  return readJson<Job | null>(jobFile(id), null) ?? (() => {
    throw new StoreError(404, "job_not_found");
  })();
}

export function findJobByUrl(url: string): Job | null {
  const parsed = parseJobUrl(url);
  return findJobById(parsed.id);
}

export function findJobById(id: string): Job | null {
  if (!JOB_ID.test(id)) return null;
  try {
    return readJson<Job | null>(jobFile(id), null);
  } catch {
    return null;
  }
}

export function upsertJob(input: Record<string, unknown>): { job: Job; created: boolean } {
  const existing = input.url ? findJobByUrl(String(input.url)) : input.id ? findJobById(String(input.id)) : null;
  const job = shape(input, existing ?? undefined);
  ensureDir(jobsDir());
  writeJsonAtomic(jobFile(job.id), job);
  return { job, created: !existing };
}

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

/** The first contact email in the stored posting, if it has one. */
export function jobEmail(job: Job): string {
  const match = String(job.description ?? "").match(EMAIL_PATTERN);
  return match ? match[0].replace(/[.,;:)\]]+$/, "").toLowerCase() : "";
}

export interface JobFilters {
  q?: string;
  status?: string;
  source?: string;
  company?: string;
  fit?: string;
  archived?: string;
  outcome?: string;
  unseen?: boolean;
  limit?: number;
  offset?: number;
}

function allJobs(): Job[] {
  let names: string[] = [];
  try {
    names = fs.readdirSync(jobsDir()).filter((name) => name.endsWith(".json"));
  } catch {
    return [];
  }
  const jobs: Job[] = [];
  for (const name of names) {
    if (!JOB_ID.test(name.replace(/\.json$/, ""))) continue;
    try {
      const job = JSON.parse(fs.readFileSync(path.join(jobsDir(), name), "utf8")) as Job;
      if (job && typeof job === "object" && job.id) jobs.push(job);
    } catch {
      // A half-written job file must not hide the rest of the queue.
    }
  }
  return jobs.sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt)));
}

export function jobSummary(job: Job) {
  return {
    id: job.id,
    source: job.source,
    sourceJobId: job.sourceJobId,
    url: job.url,
    title: job.title,
    company: job.company,
    location: job.location,
    workplace: job.workplace,
    easyApply: job.easyApply,
    status: job.status,
    outcome: job.outcome ?? "none",
    followUpAt: job.followUpAt ?? null,
    archivedAt: job.archivedAt ?? null,
    fit: { score: job.fit.score, verdict: job.fit.verdict },
    email: jobEmail(job),
    preview: job.description.replace(/\s+/g, " ").slice(0, 240),
    // The sheet and card views show the full posting without a second fetch.
    description: job.description.slice(0, 12_000),
    applicationId: job.applicationId,
    runId: job.runId,
    firstSeenRunId: job.firstSeenRunId ?? null,
    skipReason: job.skipReason ?? null,
    updatedAt: job.updatedAt,
  };
}

export function listJobs(filters: JobFilters = {}) {
  const needle = String(filters.q ?? "").trim().toLowerCase();
  const limit = Math.min(Math.max(Number(filters.limit) || 50, 1), 200);
  const offset = Math.max(Number(filters.offset) || 0, 0);
  const archived = filters.archived === "true" || filters.archived === "all" ? filters.archived : "false";
  const jobs = allJobs().filter((job) => {
    if (archived === "false" && job.archivedAt) return false;
    if (archived === "true" && !job.archivedAt) return false;
    if (filters.status && job.status !== filters.status) return false;
    if (filters.source && job.source !== filters.source) return false;
    if (filters.company && job.company.toLowerCase() !== String(filters.company).toLowerCase()) return false;
    if (filters.fit && job.fit.verdict !== filters.fit) return false;
    if (filters.outcome && filters.outcome !== "none" && job.outcome !== filters.outcome) return false;
    if (filters.outcome === "none" && job.outcome !== "none") return false;
    // Unseen means no decision yet: no skip reason and no application.
    if (filters.unseen && (job.skipReason || job.applicationId || job.status !== "discovered")) return false;
    if (!needle) return true;
    return [job.title, job.company, job.location, job.description].join(" ").toLowerCase().includes(needle);
  });

  // A posting with a contact email is the highest priority. Keep the
  // update order inside each group.
  const ordered = [...jobs].sort(
    (left, right) => Number(Boolean(jobEmail(right))) - Number(Boolean(jobEmail(left))),
  );

  const facets = {
    status: {} as Record<string, number>,
    source: {} as Record<string, number>,
    fit: {} as Record<string, number>,
    outcome: {} as Record<string, number>,
  };
  for (const job of jobs) {
    facets.status[job.status] = (facets.status[job.status] ?? 0) + 1;
    facets.source[job.source] = (facets.source[job.source] ?? 0) + 1;
    facets.fit[job.fit.verdict] = (facets.fit[job.fit.verdict] ?? 0) + 1;
    facets.outcome[job.outcome ?? "none"] = (facets.outcome[job.outcome ?? "none"] ?? 0) + 1;
  }

  return {
    items: ordered.slice(offset, offset + limit).map(jobSummary),
    total: jobs.length,
    facets,
  };
}

export function queueCounts() {
  const jobs = allJobs();
  const byStatus: Record<string, number> = {};
  let archived = 0;
  for (const job of jobs) {
    if (job.archivedAt) {
      archived += 1;
      continue;
    }
    byStatus[job.status] = (byStatus[job.status] ?? 0) + 1;
  }
  return { total: jobs.length - archived, archived, byStatus };
}

export function patchJob(id: string, patch: Record<string, unknown>): Job {
  const current = getJob(id);
  const nextStatus = patch.status as JobStatus | undefined;
  if (nextStatus && nextStatus !== current.status) {
    if (!JOB_STATUSES.includes(nextStatus)) throw new StoreError(400, "invalid_status");
    if (!TRANSITIONS[current.status].includes(nextStatus)) {
      throw new StoreError(409, "invalid_transition", { from: current.status, to: nextStatus });
    }
  }
  const next = shape({ ...patch, url: undefined }, current);
  next.status = nextStatus ?? current.status;
  next.fit = patch.fit ? normalizeFit(patch.fit) : current.fit;
  next.updatedAt = isoNow();
  writeJsonAtomic(jobFile(id), next);
  return next;
}

export function queueJob(id: string, override = false): Job {
  const job = getJob(id);
  if (job.fit.verdict === "skip" && !override) throw new StoreError(409, "fit_skip_requires_override");
  if (!["discovered", "reviewing", "failed", "skipped", "manual"].includes(job.status)) {
    throw new StoreError(409, "invalid_transition", { from: job.status, to: "queued" });
  }
  return patchJob(id, { status: "queued" });
}

export type TrackerAction =
  | "applied"
  | "rejected"
  | "interview"
  | "offer"
  | "follow_up"
  | "clear_follow_up"
  | "archive"
  | "unarchive";

/**
 * Tracker changes bypass the engine state machine on purpose: the person is
 * recording what happened outside the portal. Archived jobs stay on disk.
 */
export function trackJob(id: string, action: TrackerAction): Job {
  const job = getJob(id);
  const now = isoNow();
  const next: Job = { ...job, updatedAt: now };
  switch (action) {
    case "applied":
      next.status = "applied";
      next.outcome = "none";
      next.archivedAt = null;
      break;
    case "rejected":
      next.status = "applied";
      next.outcome = "rejected";
      next.archivedAt = now;
      break;
    case "interview":
      next.outcome = "interview";
      break;
    case "offer":
      next.outcome = "offer";
      break;
    case "follow_up":
      next.followUpAt = now;
      break;
    case "clear_follow_up":
      next.followUpAt = null;
      break;
    case "archive":
      next.archivedAt = now;
      break;
    case "unarchive":
      next.archivedAt = null;
      break;
    default:
      throw new StoreError(400, "invalid_tracker_action");
  }
  writeJsonAtomic(jobFile(id), next);
  return next;
}

/** Deterministic requirement lines, no model call. */
export function extractRequirements(description: string): string[] {
  const lines = String(description ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const bullets = lines
    .map((line) => line.replace(/^([-*•●▪]+|\d+[.)])\s*/, ""))
    .filter(
      (line, index) =>
        /^([-*•●▪]+|\d+[.)])\s+/.test(lines[index] ?? "") && line.length > 8 && line.length < 300,
    );
  if (bullets.length > 0) return Array.from(new Set(bullets)).slice(0, 15);
  const sentences = lines
    .flatMap((line) => line.split(/(?<=[.!?])\s+/))
    .filter((line) => /\b(experience|proficien|require|must|familiar|knowledge|degree|ability)\b/i.test(line))
    .map((line) => line.slice(0, 300));
  return Array.from(new Set(sentences)).slice(0, 10);
}

export interface CompanySummary {
  name: string;
  jobs: number;
  open: number;
  applied: number;
  archived: number;
  sources: string[];
  lastActivityAt: string;
}

/** Companies come from the jobs themselves; there is no second registry. */
const NO_COMPANY = /^(unknown|unknown company|n\/a|none|not specified|-)$/i;

export function companySummaries(): CompanySummary[] {
  const map = new Map<string, CompanySummary>();
  for (const job of allJobs()) {
    const name = job.company.trim();
    // A missing company is not a company. Do not invent one.
    if (!name || NO_COMPANY.test(name)) continue;
    const key = name.toLowerCase();
    const entry =
      map.get(key) ??
      ({ name, jobs: 0, open: 0, applied: 0, archived: 0, sources: [], lastActivityAt: job.updatedAt } as CompanySummary);
    entry.jobs += 1;
    if (job.archivedAt) entry.archived += 1;
    else if (job.status === "applied") entry.applied += 1;
    else entry.open += 1;
    if (!entry.sources.includes(job.source)) entry.sources.push(job.source);
    if (job.updatedAt > entry.lastActivityAt) entry.lastActivityAt = job.updatedAt;
    map.set(key, entry);
  }
  return [...map.values()].sort((left, right) => right.jobs - left.jobs || left.name.localeCompare(right.name));
}

export function deleteJob(id: string) {
  const job = getJob(id);
  if (job.applicationId) throw new StoreError(409, "job_has_application");
  fs.rmSync(jobFile(id), { force: true });
  return { removed: id };
}

export function setJobRun(id: string, runId: string | null) {
  const job = getJob(id);
  const next = { ...job, runId, updatedAt: isoNow() };
  writeJsonAtomic(jobFile(id), next);
  return next;
}

export function jobCountsForCompany(companyId: string) {
  return allJobs().filter((job) => job.companyId === companyId).length;
}

export function jobsForCompany(companyId: string) {
  return allJobs().filter((job) => job.companyId === companyId).map(jobSummary);
}

export function jobsForRun(runId: string, limit = 50) {
  return allJobs()
    .filter((job) => job.runId === runId)
    .slice(0, limit)
    .map(jobSummary);
}

export function findJobByApplicationId(applicationId: string): Job | null {
  return allJobs().find((job) => job.applicationId === applicationId) ?? null;
}
