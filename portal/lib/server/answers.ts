import path from "node:path";
import { isoNow, localDir, readJson, StoreError, text, writeJsonAtomic } from "./store";

export interface AnswerEntry {
  id: string;
  label: string;
  value: string;
  source: string;
  status: "answered" | "prefer_not_to_disclose" | "not_applicable";
  sensitivity: string;
  domain: string | null;
  keywords: string[];
  userConfirmed: true;
  createdAt: string;
  updatedAt: string;
}

interface AnswerStore {
  version: 1;
  entries: Record<string, unknown>[];
}

const file = () => path.join(localDir, "answer-bank.json");

function load(): AnswerStore {
  return readJson<AnswerStore>(file(), { version: 1, entries: [] });
}

const persist = (store: AnswerStore) => writeJsonAtomic(file(), { version: 1, entries: store.entries });

const withId = (entry: Record<string, unknown>, index: number): AnswerEntry => {
  const label = text(entry.label ?? entry.question, 300);
  return {
    id: String(entry.id ?? `bank-${index}`),
    label,
    value: String(entry.value ?? entry.answer ?? ""),
    source: text(entry.source, 120),
    status: ["prefer_not_to_disclose", "not_applicable"].includes(String(entry.status))
      ? (entry.status as AnswerEntry["status"])
      : "answered",
    sensitivity: text(entry.sensitivity, 40) || "none",
    domain: entry.domain ? text(entry.domain, 120) : null,
    keywords: Array.isArray(entry.keywords) ? entry.keywords.map((word) => text(word, 120)).filter(Boolean) : [],
    userConfirmed: true,
    createdAt: text(entry.createdAt, 40) || isoNow(),
    updatedAt: text(entry.updatedAt, 40) || isoNow(),
  };
};

export function listAnswers() {
  const store = load();
  return store.entries.map(withId);
}

function validate(input: Record<string, unknown>) {
  const errors: string[] = [];
  const label = text(input.label ?? input.question, 300);
  if (!label) errors.push("label");
  if (input.confirmed !== true) errors.push("confirmed");
  const status = String(input.status ?? "answered");
  if (!["answered", "prefer_not_to_disclose", "not_applicable"].includes(status)) errors.push("status");
  if (status === "answered" && !String(input.value ?? input.answer ?? "").trim()) errors.push("value");
  if (!text(input.source, 120)) errors.push("source");
  return errors;
}

export function addAnswer(input: Record<string, unknown>): AnswerEntry {
  const errors = validate(input);
  if (errors.length > 0) throw new StoreError(422, "invalid_answer", { errors });
  const store = load();
  const now = isoNow();
  const entry = {
    id: `bank-${Date.now().toString(36)}`,
    label: text(input.label ?? input.question, 300),
    value: String(input.value ?? input.answer ?? ""),
    source: text(input.source, 120),
    status: String(input.status ?? "answered"),
    sensitivity: text(input.sensitivity, 40) || "none",
    domain: input.domain ? text(input.domain, 120) : null,
    keywords: Array.isArray(input.keywords) ? input.keywords.map((word) => text(word, 120)).filter(Boolean) : [],
    userConfirmed: true,
    createdAt: now,
    updatedAt: now,
  };
  store.entries.push(entry);
  persist(store);
  return withId(entry, store.entries.length - 1);
}

export function updateAnswer(id: string, input: Record<string, unknown>): AnswerEntry {
  const store = load();
  const index = store.entries.findIndex((entry, position) => String(entry.id ?? `bank-${position}`) === id);
  if (index === -1) throw new StoreError(404, "answer_not_found");
  const merged: Record<string, unknown> = { ...store.entries[index], ...input, id };
  const errors = validate({ confirmed: true, source: merged.source, ...merged });
  if (errors.length > 0) throw new StoreError(422, "invalid_answer", { errors });
  merged.updatedAt = isoNow();
  store.entries[index] = merged;
  persist(store);
  return withId(merged, index);
}

export function deleteAnswer(id: string) {
  const store = load();
  const index = store.entries.findIndex((entry, position) => String(entry.id ?? `bank-${position}`) === id);
  if (index === -1) throw new StoreError(404, "answer_not_found");
  store.entries.splice(index, 1);
  persist(store);
  return { removed: id };
}

export function answerGaps() {
  const gaps = readJson<{ gaps?: unknown[] }>(path.join(localDir, "field-gaps.json"), { gaps: [] });
  const pending = readJson<{ entries?: Record<string, unknown>[]; items?: Record<string, unknown>[] }>(
    path.join(localDir, "pending-answers.json"),
    { entries: [] },
  );
  const gapList = Array.isArray(gaps.gaps)
    ? gaps.gaps.map((gap) => {
        const item = (gap ?? {}) as Record<string, unknown>;
        return { label: text(item.label ?? item.field ?? item.question, 300), count: Number(item.count) || 1 };
      })
    : [];
  const pendingList = (pending.entries ?? pending.items ?? []).map((entry) => ({
    label: text(entry.label ?? entry.question, 300),
    status: text(entry.status, 40) || "unanswered",
  }));
  return { gaps: gapList.filter((gap) => gap.label), pending: pendingList.filter((item) => item.label) };
}
