import tracker from "@/lib/tracker";
import { readApplications } from "./applications";

export const TRACKER_STATUSES: string[] = tracker.STATUSES;
export const TRACKER_SOURCES: string[] = tracker.SOURCES;

export const listTracker = tracker.list;
export const trackerSummary = tracker.summary;
export const createTrackerEntry = tracker.create;
export const updateTrackerEntry = tracker.update;
export const removeTrackerEntry = tracker.remove;
export const syncTracker = tracker.sync;
export const trackerMarkdown = tracker.toMarkdown;
export const trackerExport = tracker.exportJson;

export function appliedUnder24h() {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  return readApplications().filter(
    (record) => record.result === "submitted" && Date.parse(record.when) >= cutoff,
  ).length;
}

export function trackerSnapshot() {
  const entries = tracker.list();
  return {
    ...tracker.summary(entries),
    appliedUnder24h: appliedUnder24h(),
    entries,
  };
}
