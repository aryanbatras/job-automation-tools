import fs from "node:fs";
import path from "node:path";
import { localDir, isoNow, StoreError, text, writeJsonAtomic } from "./store";

/**
 * Application history lives in linkedin/content/local. The portal appends to
 * the same files the engine already writes, and never stores an answer value:
 * fields and questions keep labels, sources, and statuses only.
 */

export type AppResult =
  | "submitted"
  | "awaiting_approval"
  | "already_applied"
  | "submission_unverified"
  | "field_validation_error"
  | "needs_answers"
  | "task_failed"
  | "step_stalled"
  | "manual_step"
  | "blocked"
  | "skipped"
  | "error"
  | "failed";

export interface AppField {
  label: string;
  source: string;
  status: string;
  required: boolean;
}

export interface AppQuestion {
  label: string;
  type?: string;
  reason?: string;
  source?: string;
}

export interface ApplicationRecord {
  id: string;
  job: string;
  company: string;
  location: string;
  url: string;
  result: string;
  reason: string;
  gaps: string[];
  questions: AppQuestion[];
  when: string;
  runId?: string | null;
  source?: string;
  review?: string | null;
  step?: string | null;
  approvedAt?: string | null;
  verifiedAt?: string | null;
  evidence?: string;
  fit?: { score: number | null; verdict: string } | null;
  fields?: AppField[];
}

const storeFile = path.join(localDir, "applications.json");
const markdownFile = path.join(localDir, "applications.md");
const perIdDir = path.join(localDir, "applications");
const TABLE_HEADER = "# Applications\n\n| When | Job | Company | Location | Result | Detail |\n|---|---|---|---|---|---|\n";

export const FAILURE_RESULTS = new Set([
  "error",
  "task_failed",
  "needs_answers",
  "field_validation_error",
  "field_timeout",
  "manual_step",
  "step_stalled",
  "submission_unverified",
  "blocked",
]);

const clean = (value: unknown, max = 500) => text(value, max);
const nowStamp = () => new Date().toISOString().slice(0, 19);

/** Local calendar day, so the daily cap matches what the person sees. */
export function localDay(value: string | Date): string {
  const stamp = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(stamp.getTime())) return String(value).slice(0, 10);
  const offset = stamp.getTimezoneOffset() * 60_000;
  return new Date(stamp.getTime() - offset).toISOString().slice(0, 10);
}

/** Verified submissions made today, in local time. */
export function submittedToday(records: ApplicationRecord[] = readApplications()): number {
  const today = localDay(new Date());
  return records.filter((record) => record.result === "submitted" && localDay(record.when) === today).length;
}

export function normalizeApplication(input: Record<string, unknown>): ApplicationRecord {
  const id = clean(input.id, 64);
  const fields = Array.isArray(input.fields)
    ? input.fields.slice(0, 200).map((field) => {
        const item = field as Record<string, unknown>;
        return {
          label: clean(item.label, 300),
          source: clean(item.source, 60),
          status: clean(item.status, 40),
          required: Boolean(item.required),
        };
      })
    : [];
  const questions = Array.isArray(input.questions)
    ? input.questions.slice(0, 100).map((question) => {
        const item = question as Record<string, unknown>;
        return {
          label: clean(item.label, 300),
          type: clean(item.type, 40) || undefined,
          reason: clean(item.reason, 160) || undefined,
          source: clean(item.source, 60) || undefined,
        };
      })
    : [];
  return {
    id,
    job: clean(input.job, 300),
    company: clean(input.company, 200),
    location: clean(input.location, 200),
    url: /^https?:\/\//i.test(String(input.url ?? "")) ? String(input.url).slice(0, 600) : id ? `https://www.linkedin.com/jobs/view/${id}/` : "",
    result: clean(input.result, 60) || "unknown",
    reason: clean(input.reason, 500),
    gaps: Array.isArray(input.gaps) ? input.gaps.map((gap) => clean(gap, 300)).filter(Boolean).slice(0, 50) : [],
    questions,
    when: clean(input.when, 40) || nowStamp(),
    runId: input.runId ? clean(input.runId, 64) : null,
    source: clean(input.source, 40) || "linkedin",
    review: input.review ? clean(input.review, 80) : null,
    step: input.step ? clean(input.step, 80) : null,
    approvedAt: input.approvedAt ? clean(input.approvedAt, 40) : null,
    verifiedAt: input.verifiedAt ? clean(input.verifiedAt, 40) : null,
    evidence: clean(input.evidence, 1000),
    fit: input.fit && typeof input.fit === "object"
      ? {
          score: typeof (input.fit as { score?: unknown }).score === "number" ? ((input.fit as { score: number }).score) : null,
          verdict: clean((input.fit as { verdict?: unknown }).verdict, 20) || "review",
        }
      : null,
    fields,
  };
}

export function readApplications(): ApplicationRecord[] {
  const merged = new Map<string, ApplicationRecord>();
  // One job has one outcome per result. Older per-id files carry no date; use
  // the file's own mtime instead of stamping them with today, or every old
  // submission would count against today's daily cap.
  const ingest = (raw: unknown, fallbackWhen?: string, override = false) => {
    if (!raw || typeof raw !== "object") return;
    const value = { ...(raw as Record<string, unknown>) };
    if (!value.when && fallbackWhen) value.when = fallbackWhen;
    const record = normalizeApplication(value);
    const key = `${record.id}|${record.result}`;
    const existing = merged.get(key);
    if (override || !existing || (record.fields?.length ?? 0) > (existing.fields?.length ?? 0)) {
      merged.set(key, record);
    }
  };

  try {
    for (const name of fs.readdirSync(perIdDir)) {
      if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}\.json$/.test(name)) continue;
      const file = path.join(perIdDir, name);
      try {
        const stat = fs.statSync(file);
        ingest(JSON.parse(fs.readFileSync(file, "utf8")), stat.mtime.toISOString().slice(0, 19));
      } catch {
        // One malformed record must not hide the rest.
      }
    }
  } catch {
    // No per-id directory yet.
  }

  try {
    const stored = JSON.parse(fs.readFileSync(storeFile, "utf8"));
    if (Array.isArray(stored)) stored.forEach((record) => ingest(record, undefined, true));
  } catch {
    // No history yet.
  }

  return [...merged.values()].sort((left, right) => String(right.when).localeCompare(String(left.when)));
}

function writeMarkdown(records: ApplicationRecord[]) {
  const rows = records.map((record) => {
    const detail = (record.reason || (record.gaps ?? []).slice(0, 4).join("; ") || "").replace(/\|/g, "/");
    return `| ${record.when} | ${record.job} | ${record.company} | ${record.location} | ${record.result} | ${detail} |`;
  });
  const body = `${TABLE_HEADER}${rows.join("\n")}\n`;
  fs.writeFileSync(markdownFile, body, { mode: 0o600 });
}

export function appendApplications(records: Record<string, unknown>[]) {
  const existing = readApplications();
  const seen = new Set(existing.map((record) => `${record.id}|${record.when}|${record.result}`));
  const added: ApplicationRecord[] = [];
  for (const raw of records) {
    const record = normalizeApplication(raw);
    const key = `${record.id}|${record.when}|${record.result}`;
    if (seen.has(key)) continue;
    seen.add(key);
    added.push(record);
    existing.push(record);
  }
  if (added.length === 0) return [];

  const stored = [...existing].sort((left, right) => String(left.when).localeCompare(String(right.when)));
  writeJsonAtomic(storeFile, stored);
  fs.mkdirSync(perIdDir, { recursive: true, mode: 0o700 });
  for (const record of added) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(record.id)) continue;
    writeJsonAtomic(path.join(perIdDir, `${record.id}.json`), record);
  }
  writeMarkdown(existing);
  return added;
}

export function getApplication(id: string): ApplicationRecord {
  const found = readApplications().find((record) => record.id === id);
  if (!found) throw new StoreError(404, "application_not_found");
  return found;
}

export function updateApplication(id: string, patch: Partial<ApplicationRecord>): ApplicationRecord {
  const current = getApplication(id);
  const next = normalizeApplication({ ...current, ...patch, when: current.when });
  const all = readApplications().map((record) => (record.id === id && record.when === current.when && record.result === current.result ? next : record));
  writeJsonAtomic(storeFile, [...all].sort((left, right) => String(left.when).localeCompare(String(right.when))));
  if (/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id)) {
    writeJsonAtomic(path.join(perIdDir, `${id}.json`), next);
  }
  return next;
}

export function approveApplication(id: string): ApplicationRecord {
  const current = getApplication(id);
  if (current.result !== "awaiting_approval") throw new StoreError(409, "application_not_awaiting_approval");
  return updateApplication(id, { approvedAt: isoNow() });
}

export function applicationMetrics(records: ApplicationRecord[] = readApplications()) {
  const counts = new Map<string, number>();
  for (const record of records) counts.set(record.result, (counts.get(record.result) ?? 0) + 1);
  const submitted = counts.get("submitted") ?? 0;
  const unverified = counts.get("submission_unverified") ?? 0;
  const failed = records.filter((record) => FAILURE_RESULTS.has(record.result)).length;
  const attempted = submitted + unverified + failed;
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const appliedUnder24h = records.filter(
    (record) => record.result === "submitted" && Date.parse(record.when) >= cutoff,
  ).length;
  const appliedToday = submittedToday(records);

  const failures = new Map<string, number>();
  for (const record of records) {
    if (!FAILURE_RESULTS.has(record.result)) continue;
    const reason = (record.reason || record.result).split(/\s*[|;]\s*/)[0].slice(0, 120);
    failures.set(reason, (failures.get(reason) ?? 0) + 1);
  }

  const gaps = new Map<string, number>();
  for (const record of records) {
    for (const gap of record.gaps ?? []) {
      const label = String(gap).replace(/\s*\([^)]*\)\s*$/, "").trim();
      if (label) gaps.set(label, (gaps.get(label) ?? 0) + 1);
    }
  }

  return {
    total: records.length,
    submitted,
    unverified,
    failed,
    awaitingApproval: counts.get("awaiting_approval") ?? 0,
    alreadyApplied: counts.get("already_applied") ?? 0,
    skipped: counts.get("skipped") ?? 0,
    attempted,
    successRate: attempted > 0 ? Math.round((submitted / attempted) * 1000) / 10 : null,
    appliedUnder24h,
    appliedToday,
    byResult: [...counts.entries()].map(([result, count]) => ({ result, count })).sort((a, b) => b.count - a.count),
    topFailures: [...failures.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count).slice(0, 8),
    openQuestions: [...gaps.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, 10),
    lastAppliedAt: records.find((record) => record.result === "submitted")?.when ?? null,
  };
}

/** An unverified submission blocks every new application until it is verified. */
export function blockingUnverified(): ApplicationRecord | null {
  const records = readApplications();
  const unverified = records.filter((record) => record.result === "submission_unverified");
  if (unverified.length === 0) return null;
  const latest = unverified[0];
  const resolved = records.some(
    (record) => record.id === latest.id && ["submitted", "already_applied"].includes(record.result) && String(record.when) >= String(latest.when),
  );
  return resolved ? null : latest;
}
