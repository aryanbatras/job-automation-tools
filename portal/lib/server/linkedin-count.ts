import { dataPath, isoNow, readJson, StoreError, text, writeJsonAtomic } from "./store";
import { applicationMetrics } from "./applications";

/**
 * The LinkedIn Applied page is the only trusted count. Each tracker scan
 * saves a snapshot; the local records stay beside it, never above it.
 */
export interface LinkedInCountSnapshot {
  count: number;
  jobIds: string[];
  runId: string | null;
  scannedAt: string;
}

const file = () => dataPath("linkedin-count.json");
const LIMIT = 50;

export function readSnapshots(): LinkedInCountSnapshot[] {
  const stored = readJson<LinkedInCountSnapshot[]>(file(), []);
  return Array.isArray(stored) ? stored.filter((item) => item && typeof item.count === "number") : [];
}

export function recordLinkedInCount(input: Record<string, unknown>): LinkedInCountSnapshot {
  const count = Number(input.count);
  if (!Number.isInteger(count) || count < 0) throw new StoreError(422, "invalid_linkedin_count");
  const snapshot: LinkedInCountSnapshot = {
    count,
    jobIds: Array.isArray(input.jobIds)
      ? input.jobIds.map((id) => text(id, 40)).filter(Boolean).slice(0, 500)
      : [],
    runId: typeof input.runId === "string" && input.runId ? text(input.runId, 64) : null,
    scannedAt: isoNow(),
  };
  const snapshots = [snapshot, ...readSnapshots()].slice(0, LIMIT);
  writeJsonAtomic(file(), snapshots);
  return snapshot;
}

export function latestLinkedInCount(): LinkedInCountSnapshot | null {
  return readSnapshots()[0] ?? null;
}

export interface CountView {
  snapshot: LinkedInCountSnapshot | null;
  localSubmitted: number;
  appliedUnder24h: number;
  drift: number | null;
  ageHours: number | null;
  stale: boolean;
}

export function linkedinCountView(): CountView {
  const snapshot = latestLinkedInCount();
  const metrics = applicationMetrics();
  const ageHours = snapshot ? Math.round((Date.now() - Date.parse(snapshot.scannedAt)) / 3_600_000) : null;
  return {
    snapshot,
    localSubmitted: metrics.submitted,
    appliedUnder24h: metrics.appliedUnder24h,
    drift: snapshot ? metrics.submitted - snapshot.count : null,
    ageHours,
    stale: ageHours !== null && ageHours > 24,
  };
}
