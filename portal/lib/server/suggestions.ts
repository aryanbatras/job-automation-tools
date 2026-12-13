import { randomUUID } from "node:crypto";
import { dataPath, isoNow, readJson, StoreError, text, writeJsonAtomic } from "./store";

export interface Suggestion {
  id: string;
  path: string;
  value: string;
  source: string;
  reason: string;
  confidence: "high" | "medium" | "low";
  status: "pending" | "accepted" | "rejected";
  createdAt: string;
  reviewedAt: string | null;
}

interface SuggestionStore {
  version: 1;
  updatedAt: string;
  items: Suggestion[];
}

const file = () => dataPath("suggestions.json");
const EMPTY: SuggestionStore = { version: 1, updatedAt: new Date(0).toISOString(), items: [] };

export const readSuggestions = (): SuggestionStore => readJson<SuggestionStore>(file(), { ...EMPTY, items: [] });

export function recordSuggestions(input: Record<string, unknown>[]): Suggestion[] {
  if (!Array.isArray(input)) throw new StoreError(422, "suggestions_required");
  const store = readSuggestions();
  const existing = new Set(store.items.filter((item) => item.status === "pending").map((item) => `${item.path}|${item.value}`));
  const added: Suggestion[] = [];
  for (const raw of input.slice(0, 100)) {
    const path = text(raw.path, 200);
    const value = text(raw.value, 1000);
    if (!path || !value) continue;
    if (/^sensitive\./.test(path)) continue;
    const key = `${path}|${value}`;
    if (existing.has(key)) continue;
    existing.add(key);
    added.push({
      id: `sug-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`,
      path,
      value,
      source: text(raw.source, 60) || "resume",
      reason: text(raw.reason, 500),
      confidence: ["high", "medium", "low"].includes(String(raw.confidence)) ? (raw.confidence as Suggestion["confidence"]) : "medium",
      status: "pending",
      createdAt: isoNow(),
      reviewedAt: null,
    });
  }
  if (added.length > 0) {
    writeJsonAtomic(file(), { version: 1, updatedAt: isoNow(), items: [...added, ...store.items].slice(0, 500) });
  }
  return added;
}

export function getSuggestion(id: string): Suggestion {
  const found = readSuggestions().items.find((item) => item.id === id);
  if (!found) throw new StoreError(404, "suggestion_not_found");
  return found;
}

export function reviewSuggestion(id: string, status: "accepted" | "rejected"): Suggestion {
  const store = readSuggestions();
  const found = store.items.find((item) => item.id === id);
  if (!found) throw new StoreError(404, "suggestion_not_found");
  if (found.status !== "pending") throw new StoreError(409, "suggestion_already_reviewed");
  const next = { ...found, status, reviewedAt: isoNow() };
  store.items = store.items.map((item) => (item.id === id ? next : item));
  store.updatedAt = isoNow();
  writeJsonAtomic(file(), store);
  return next;
}
