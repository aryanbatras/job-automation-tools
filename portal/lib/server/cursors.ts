import { createHash } from "node:crypto";
import { dataPath, isoNow, readJson, StoreError, text, writeJsonAtomic } from "./store";
import { getRun, updateRun } from "./runs";

/**
 * A cursor is the memory of one search. It holds the next page and every job
 * id already seen, so a later run continues where the last one stopped
 * instead of reading page 1 again.
 */
export type CursorSource = "linkedin-search" | "linkedin-posts" | "whatsapp" | "email";
export const CURSOR_SOURCES: CursorSource[] = ["linkedin-search", "linkedin-posts", "whatsapp", "email"];
export const MAX_SEEN_IDS = 1000;
export const CURSOR_KEY = /^(?:linkedin-search|linkedin-posts|whatsapp|email):[a-z0-9][a-z0-9-]{0,59}:[a-f0-9]{8}$/;

export interface Cursor {
  key: string;
  source: CursorSource;
  keyword: string;
  filters: string[];
  nextPage: number;
  seenIds: string[];
  lastSeenAt: string | null;
  exhaustedAt: string | null;
  lastRunId: string | null;
  createdAt: string;
  updatedAt: string;
}

const storeFile = () => dataPath("cursors.json");

const slug = (value: string) =>
  value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "kw";

export function normalizeFilters(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return [...new Set(input.map((item) => text(item, 40).toLowerCase()).filter(Boolean))].sort().slice(0, 20);
}

export function cursorKey(input: { source: CursorSource; keyword: string; filters?: unknown }): string {
  if (!CURSOR_SOURCES.includes(input.source)) throw new StoreError(400, "invalid_cursor_source");
  const keyword = text(input.keyword, 200).toLowerCase();
  if (!keyword) throw new StoreError(400, "cursor_keyword_required");
  const filters = normalizeFilters(input.filters);
  const digest = createHash("sha1").update(`${keyword}\n${filters.join("|")}`).digest("hex").slice(0, 8);
  return `${input.source}:${slug(keyword)}:${digest}`;
}

export function assertCursorKey(value: unknown): string {
  const key = String(value ?? "");
  if (!CURSOR_KEY.test(key)) throw new StoreError(400, "invalid_cursor_key");
  return key;
}

type CursorStore = Record<string, Cursor>;

export function readCursorStore(): CursorStore {
  const stored = readJson<CursorStore>(storeFile(), {});
  return stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
}

export function listCursors(): Cursor[] {
  return Object.values(readCursorStore()).sort((left, right) =>
    String(right.updatedAt).localeCompare(String(left.updatedAt)),
  );
}

export function getCursor(key: string): Cursor {
  const cursor = readCursorStore()[assertCursorKey(key)];
  if (!cursor) throw new StoreError(404, "cursor_not_found");
  return cursor;
}

function shape(key: string, input: Partial<Cursor>, existing?: Cursor): Cursor {
  const now = isoNow();
  const source = (CURSOR_SOURCES.includes(input.source as CursorSource)
    ? input.source
    : existing?.source) as CursorSource;
  return {
    key,
    source,
    keyword: text(input.keyword ?? existing?.keyword, 200),
    filters: input.filters === undefined ? existing?.filters ?? [] : normalizeFilters(input.filters),
    nextPage: Math.max(1, Math.min(100, Math.round(Number(input.nextPage ?? existing?.nextPage ?? 1)))),
    seenIds: input.seenIds === undefined ? existing?.seenIds ?? [] : input.seenIds,
    lastSeenAt: input.lastSeenAt === undefined ? existing?.lastSeenAt ?? null : input.lastSeenAt,
    exhaustedAt: input.exhaustedAt === undefined ? existing?.exhaustedAt ?? null : input.exhaustedAt,
    lastRunId: input.lastRunId === undefined ? existing?.lastRunId ?? null : input.lastRunId,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}

function cleanSeenIds(input: unknown, previous: string[] = []): string[] {
  const incoming = Array.isArray(input) ? input : [];
  const merged = [...previous];
  for (const item of incoming) {
    const id = text(item, 40);
    if (id && !merged.includes(id)) merged.push(id);
  }
  // Keep the newest ids. The list is a guard against re-opening old jobs, so
  // the oldest entries are the first to go.
  return merged.slice(-MAX_SEEN_IDS);
}

export interface AdvanceCursorInput {
  key: string;
  source?: CursorSource;
  keyword?: string;
  filters?: unknown;
  page?: number;
  seenIds?: unknown;
  lastRunId?: string | null;
  exhausted?: boolean;
}

export function advanceCursor(input: AdvanceCursorInput): Cursor {
  const key = assertCursorKey(input.key);
  const store = readCursorStore();
  const existing = store[key];
  const page = Math.max(1, Math.round(Number(input.page) || existing?.nextPage || 1));
  const now = isoNow();
  const next = shape(key, {
    source: input.source,
    keyword: input.keyword,
    filters: input.filters as string[] | undefined,
    nextPage: input.exhausted ? page : page + 1,
    seenIds: cleanSeenIds(input.seenIds, existing?.seenIds ?? []),
    lastSeenAt: now,
    exhaustedAt: input.exhausted ? now : null,
    lastRunId: input.lastRunId ?? existing?.lastRunId ?? null,
  }, existing);
  store[key] = next;
  writeJsonAtomic(storeFile(), store);
  return next;
}

export function resetCursor(key: string): Cursor {
  const current = getCursor(key);
  const store = readCursorStore();
  const next = { ...current, nextPage: 1, seenIds: [], exhaustedAt: null, lastSeenAt: null, updatedAt: isoNow() };
  store[key] = next;
  writeJsonAtomic(storeFile(), store);
  return next;
}

export interface SearchStep {
  keyword: string | null;
  keywordIndex: number;
  key: string | null;
  page: number;
  skipIds: string[];
  exhausted: boolean;
  maxPages: number;
  reason?: string;
}

function searchFilters(run: { config: { remoteOnly: boolean } }): string[] {
  return run.config.remoteOnly ? ["remote"] : [];
}

/** The next page a scrape run must read, from its saved cursors. */
export function nextSearchStep(runId: string): SearchStep {
  const run = getRun(runId);
  if (run.mode !== "scrape") throw new StoreError(409, "cursor_step_requires_scrape_run");
  const keywords = run.config.keywords;
  if (keywords.length === 0) {
    return { keyword: null, keywordIndex: 0, key: null, page: 1, skipIds: [], exhausted: true, maxPages: run.config.maxPages, reason: "no_keywords" };
  }
  const filters = searchFilters(run);
  const store = readCursorStore();
  const start = Math.min(Math.max(run.cursor.keywordIndex, 0), keywords.length - 1);
  for (let index = start; index < keywords.length; index += 1) {
    const key = cursorKey({ source: "linkedin-search", keyword: keywords[index], filters });
    const cursor = store[key];
    if (!cursor?.exhaustedAt) {
      return {
        keyword: keywords[index],
        keywordIndex: index,
        key,
        page: cursor?.nextPage ?? 1,
        skipIds: cursor?.seenIds ?? [],
        exhausted: false,
        maxPages: run.config.maxPages,
      };
    }
  }
  return { keyword: null, keywordIndex: keywords.length, key: null, page: 1, skipIds: [], exhausted: true, maxPages: run.config.maxPages };
}

export interface AdvanceSearchInput {
  runId: string;
  keyword: string;
  page: number;
  seenIds?: unknown;
  exhausted?: boolean;
}

/** Save one processed search page and move the run cursor with it. */
export function advanceSearchCursor(input: AdvanceSearchInput) {
  const run = getRun(input.runId);
  if (run.mode !== "scrape") throw new StoreError(409, "cursor_step_requires_scrape_run");
  const keyword = text(input.keyword, 200);
  if (!keyword) throw new StoreError(400, "cursor_keyword_required");
  const filters = searchFilters(run);
  const key = cursorKey({ source: "linkedin-search", keyword, filters });
  const cursor = advanceCursor({
    key,
    source: "linkedin-search",
    keyword,
    filters,
    page: input.page,
    seenIds: input.seenIds,
    lastRunId: run.id,
    exhausted: input.exhausted === true,
  });
  const keywordIndex = run.config.keywords.indexOf(keyword);
  const next = updateRun(run.id, (current) => ({
    cursor: {
      keywordIndex: input.exhausted === true ? Math.max(0, keywordIndex) + 1 : Math.max(0, keywordIndex),
      pageIndex: input.exhausted === true ? 0 : Math.max(1, Math.round(Number(input.page) || 1)),
      jobId: null,
    },
    counts: { ...current.counts, searches: current.counts.searches + 1 },
  }));
  return { cursor, run: { id: next.id, cursor: next.cursor, counts: next.counts } };
}
