import { randomUUID } from "node:crypto";
import { dataPath, isoNow, readJson, StoreError, text, writeJsonAtomic } from "./store";

/**
 * The failure notebook. Every hard stop keeps the job, the step, the field,
 * and the message, so a fix can be applied and the same step resumed. The
 * notebook is also what makes later runs avoid the same stop.
 */
export interface FailureRecord {
  id: string;
  runId: string;
  jobId: string | null;
  reason: string;
  step: string | null;
  fieldLabel: string;
  errorText: string;
  status: "open" | "fixed" | "handed_off";
  fixNote: string;
  at: string;
  fixedAt: string | null;
}

const file = () => dataPath("failures.json");
const LIMIT = 200;

export function listFailures(limit = 50): FailureRecord[] {
  const stored = readJson<FailureRecord[]>(file(), []);
  return (Array.isArray(stored) ? stored : []).slice(0, Math.min(Math.max(limit, 1), LIMIT));
}

export function recordFailure(input: Record<string, unknown>): FailureRecord {
  const existing = listFailures(LIMIT);
  const record: FailureRecord = {
    id: `fail-${randomUUID().slice(0, 8)}`,
    runId: text(input.runId, 64),
    jobId: input.jobId ? text(input.jobId, 64) : null,
    reason: text(input.reason, 80) || "paused",
    step: input.step ? text(input.step, 80) : null,
    fieldLabel: text(input.fieldLabel, 200),
    errorText: text(input.errorText, 300),
    status: "open",
    fixNote: "",
    at: isoNow(),
    fixedAt: null,
  };
  if (!record.runId) throw new StoreError(400, "run_id_required");
  writeJsonAtomic(file(), [record, ...existing].slice(0, LIMIT));
  return record;
}

export function annotateFailure(id: string, patch: Record<string, unknown>): FailureRecord {
  const records = listFailures(LIMIT);
  const index = records.findIndex((record) => record.id === id);
  if (index === -1) throw new StoreError(404, "failure_not_found");
  const current = records[index];
  const status =
    patch.status === "fixed" || patch.status === "handed_off" || patch.status === "open"
      ? patch.status
      : current.status;
  const next: FailureRecord = {
    ...current,
    status,
    fixNote: patch.fixNote === undefined ? current.fixNote : text(patch.fixNote, 500),
    fixedAt: status === "fixed" && !current.fixedAt ? isoNow() : current.fixedAt,
  };
  records[index] = next;
  writeJsonAtomic(file(), records);
  return next;
}

export function failuresForRun(runId: string): FailureRecord[] {
  return listFailures(LIMIT).filter((record) => record.runId === runId);
}
