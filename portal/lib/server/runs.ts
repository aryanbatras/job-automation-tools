import fs from "node:fs";
import path from "node:path";
import { dataDir, dataPath, ensureDir, isoNow, readJson, root, RUN_ID, StoreError, writeJsonAtomic } from "./store";

export type RunMode =
  | "scrape"
  | "posts"
  | "review"
  | "auto"
  | "submit"
  | "verify"
  | "generic"
  | "whatsapp"
  | "profile"
  | "tracker"
  | "email-send";
export type WhatsAppMode = "scan" | "collect" | "review";

/** A run kind groups modes by what they may do to a browser page. */
export type RunKind = "scraper" | "automation" | "email";

const MODE_KIND: Record<RunMode, RunKind> = {
  scrape: "scraper",
  posts: "scraper",
  whatsapp: "scraper",
  profile: "scraper",
  "email-send": "email",
  review: "automation",
  auto: "automation",
  submit: "automation",
  verify: "automation",
  generic: "automation",
  tracker: "automation",
};

export function runKind(mode: RunMode): RunKind {
  return MODE_KIND[mode] ?? "automation";
}
export type RunStatus =
  | "starting"
  | "running"
  | "waiting_for_mcp"
  | "paused"
  | "awaiting_approval"
  | "completed"
  | "stopped"
  | "failed"
  | "interrupted";

export const ACTIVE_STATUSES: RunStatus[] = ["starting", "running", "waiting_for_mcp", "paused", "awaiting_approval"];
export const TERMINAL_STATUSES: RunStatus[] = ["completed", "stopped", "failed", "interrupted"];

export interface RunEvent {
  at: string;
  level: "info" | "warn" | "error";
  type: string;
  message: string;
  meta?: unknown;
}

export interface RunAuthorization {
  at: string;
  scope: "linkedin-easy-apply";
  maxApplications: number;
  confirmed: true;
}

export interface RunJournal {
  version: 1;
  id: string;
  mode: RunMode;
  kind: RunKind;
  engine: "agent";
  executor: "opencode";
  status: RunStatus;
  authorized: boolean;
  authorization: RunAuthorization | null;
  config: {
    keywords: string[];
    excludeWords: string[];
    maxJobs: number;
    maxPages: number;
    jobId: string | null;
    applicationId: string | null;
    channels: string[];
    whatsappMode: WhatsAppMode;
    filters: string[];
    remoteOnly: boolean;
    linksOnly: boolean;
    sinceDays: number;
    maxPosts: number;
    templateId: string | null;
    recipientIds: string[];
  };
  agent: { name: string; sessionId: string | null; model: string | null; pid: number | null; logPath: string };
  cursor: { keywordIndex: number; pageIndex: number; jobId: string | null };
  pending: null | { task: string; requestId: string; filename: string; jobId: string | null; expiresAt: string };
  current: null | { jobId: string; applicationId: string | null; step: string | null };
  counts: {
    searches: number;
    candidates: number;
    reviewed: number;
    attempted: number;
    submitted: number;
    unverified: number;
    skipped: number;
    failed: number;
    cycles: number;
  };
  results: Record<string, unknown>[];
  events: RunEvent[];
  error: null | { reason: string; message: string; jobId?: string | null };
  summary: string;
  createdAt: string;
  startedAt: string | null;
  updatedAt: string;
  endedAt: string | null;
}

const MAX_EVENTS = 300;
const MAX_RESULTS = 400;

const runsDir = () => dataPath("runs");
export const runFile = (id: string) => {
  if (!RUN_ID.test(id)) throw new StoreError(400, "invalid_run_id");
  return path.join(runsDir(), `${id}.json`);
};
export const runLogPath = (id: string) => {
  if (!RUN_ID.test(id)) throw new StoreError(400, "invalid_run_id");
  return path.join(dataDir, "logs", `${id}.ndjson`);
};

export const initialCounts = (): RunJournal["counts"] => ({
  searches: 0,
  candidates: 0,
  reviewed: 0,
  attempted: 0,
  submitted: 0,
  unverified: 0,
  skipped: 0,
  failed: 0,
  cycles: 0,
});

export function createRunJournal(id: string, mode: RunMode, config: Partial<RunJournal["config"]>, options: {
  authorized: boolean;
  authorization: RunAuthorization | null;
  agentName: string;
  model: string | null;
}): RunJournal {
  const now = isoNow();
  const journal: RunJournal = {
    version: 1,
    id,
    mode,
    kind: runKind(mode),
    engine: "agent",
    executor: "opencode",
    status: "starting",
    authorized: options.authorized,
    authorization: options.authorization,
    config: {
      keywords: Array.isArray(config.keywords) ? config.keywords : [],
      excludeWords: Array.isArray(config.excludeWords) ? config.excludeWords : [],
      maxJobs: Number(config.maxJobs) || 5,
      maxPages: Number(config.maxPages) || 2,
      jobId: config.jobId ?? null,
      applicationId: config.applicationId ?? null,
      channels: Array.isArray(config.channels) ? config.channels.map(String).filter(Boolean).slice(0, 10) : [],
      // One pipeline: a read always stores messages and collects job links.
      whatsappMode: "collect",
      filters: Array.isArray(config.filters) ? config.filters : [],
      remoteOnly: Boolean(config.remoteOnly),
      linksOnly: Boolean(config.linksOnly),
      sinceDays: Number(config.sinceDays) === 0 || Number(config.sinceDays) > 0 ? Number(config.sinceDays) : 7,
      maxPosts: Math.max(1, Math.min(100, Number(config.maxPosts) || 80)),
      templateId: config.templateId ?? null,
      recipientIds: Array.isArray(config.recipientIds) ? config.recipientIds.map(String).slice(0, 200) : [],
    },
    agent: {
      name: options.agentName,
      sessionId: null,
      model: options.model,
      pid: null,
      logPath: path.relative(root, runLogPath(id)),
    },
    cursor: { keywordIndex: 0, pageIndex: 0, jobId: null },
    pending: null,
    current: null,
    counts: initialCounts(),
    results: [],
    events: [],
    error: null,
    summary: "",
    createdAt: now,
    startedAt: null,
    updatedAt: now,
    endedAt: null,
  };
  writeRun(journal);
  return journal;
}

export function writeRun(journal: RunJournal): RunJournal {
  ensureDir(runsDir());
  journal.updatedAt = isoNow();
  writeJsonAtomic(runFile(journal.id), journal);
  return journal;
}

function withConfigDefaults(run: RunJournal): RunJournal {
  return {
    ...run,
    kind: run.kind ?? runKind(run.mode),
    config: {
      keywords: Array.isArray(run.config?.keywords) ? run.config.keywords : [],
      excludeWords: Array.isArray(run.config?.excludeWords) ? run.config.excludeWords : [],
      maxJobs: Number(run.config?.maxJobs) || 5,
      maxPages: Number(run.config?.maxPages) || 2,
      jobId: run.config?.jobId ?? null,
      applicationId: run.config?.applicationId ?? null,
      channels: Array.isArray(run.config?.channels)
        ? run.config.channels
        : typeof (run.config as { channel?: unknown } | undefined)?.channel === "string"
          ? [(run.config as unknown as { channel: string }).channel]
          : [],
      whatsappMode: "collect",
      filters: Array.isArray(run.config?.filters) ? run.config.filters : [],
      remoteOnly: Boolean(run.config?.remoteOnly),
      linksOnly: Boolean(run.config?.linksOnly),
      sinceDays:
        Number(run.config?.sinceDays) === 0 || Number(run.config?.sinceDays) > 0
          ? Number(run.config?.sinceDays)
          : 7,
      maxPosts: Math.max(1, Math.min(100, Number(run.config?.maxPosts) || 80)),
      templateId: run.config?.templateId ?? null,
      recipientIds: Array.isArray(run.config?.recipientIds) ? run.config.recipientIds.map(String).slice(0, 200) : [],
    },
  };
}

export function getRun(id: string): RunJournal {
  const value = readJson<RunJournal | null>(runFile(id), null);
  if (!value) throw new StoreError(404, "run_not_found");
  return withConfigDefaults(value);
}

export function tryGetRun(id: string): RunJournal | null {
  try {
    return getRun(id);
  } catch {
    return null;
  }
}

function readJournals(): RunJournal[] {
  let names: string[] = [];
  try {
    names = fs.readdirSync(runsDir()).filter((name) => name.endsWith(".json"));
  } catch {
    return [];
  }
  const runs: RunJournal[] = [];
  for (const name of names) {
    if (!RUN_ID.test(name.replace(/\.json$/, ""))) continue;
    try {
      const run = JSON.parse(fs.readFileSync(path.join(runsDir(), name), "utf8")) as RunJournal;
      if (run && run.id) runs.push(withConfigDefaults(run));
    } catch {
      // A half-written journal must not hide the rest.
    }
  }
  return runs;
}

let reconciled = false;

export interface RunQuery {
  status?: string;
  mode?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

/** Every run that matches, newest first. The search is plain text over the
 * record, so an old run stays reachable by its id, keyword, channel or note. */
function matchingRuns(filters: RunQuery): RunJournal[] {
  // The portal can restart while an agent is running. Reconcile once per
  // process, before the first read, so a dead run never blocks a new one.
  if (!reconciled) {
    reconciled = true;
    reconcileInterrupted();
  }
  const needle = String(filters.q ?? "")
    .trim()
    .toLowerCase();
  return readJournals()
    .filter((run) => (!filters.status || run.status === filters.status) && (!filters.mode || run.mode === filters.mode))
    .filter((run) => {
      if (!needle) return true;
      const haystack = [
        run.id,
        run.mode,
        run.status,
        run.summary,
        run.error?.message ?? "",
        run.config.jobId ?? "",
        ...run.config.keywords,
        ...run.config.channels,
        ...run.events.slice(-20).map((event) => event.message),
      ]
        .join("\n")
        .toLowerCase();
      return haystack.includes(needle);
    })
    .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)));
}

export function listRuns(filters: RunQuery = {}): RunJournal[] {
  const limit = Math.min(Math.max(Number(filters.limit) || 40, 1), 5000);
  const offset = Math.max(Number(filters.offset) || 0, 0);
  return matchingRuns(filters).slice(offset, offset + limit);
}

/** One page of runs for the runs page, with the full count for the pager. */
export function pageRuns(filters: RunQuery & { page?: number; perPage?: number } = {}) {
  const perPage = Math.min(Math.max(Number(filters.perPage) || 20, 1), 100);
  const all = matchingRuns(filters);
  const pages = Math.max(1, Math.ceil(all.length / perPage));
  const page = Math.min(Math.max(Math.floor(Number(filters.page) || 1), 1), pages);
  return {
    items: all.slice((page - 1) * perPage, page * perPage),
    total: all.length,
    page,
    pages,
    perPage,
  };
}

export function runSummary(run: RunJournal) {
  return {
    id: run.id,
    mode: run.mode,
    kind: run.kind,
    status: run.status,
    authorized: run.authorized,
    config: run.config,
    current: run.current,
    counts: run.counts,
    error: run.error,
    summary: run.summary,
    createdAt: run.createdAt,
    startedAt: run.startedAt,
    updatedAt: run.updatedAt,
    endedAt: run.endedAt,
  };
}

export function activeRun(): RunJournal | null {
  return listRuns({ limit: 200 }).find((run) => ACTIVE_STATUSES.includes(run.status)) ?? null;
}

const SECRET_KEYS = new Set(["value", "answer", "password", "secret", "token", "apikey", "api_key", "authorization"]);

export function sanitizeEventMeta(meta: unknown, depth = 0): unknown {
  if (depth > 4) return undefined;
  if (Array.isArray(meta)) return meta.slice(0, 50).map((item) => sanitizeEventMeta(item, depth + 1));
  if (meta && typeof meta === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(meta as Record<string, unknown>)) {
      if (SECRET_KEYS.has(key.toLowerCase())) continue;
      const cleaned = sanitizeEventMeta(value, depth + 1);
      if (cleaned !== undefined) output[key] = cleaned;
    }
    return output;
  }
  if (typeof meta === "string") return meta.slice(0, 500);
  if (typeof meta === "number" || typeof meta === "boolean" || meta === null) return meta;
  return undefined;
}

export function appendRunEvent(id: string, event: Partial<RunEvent>): RunJournal {
  const run = getRun(id);
  const next: RunEvent = {
    at: isoNow(),
    level: event.level === "warn" || event.level === "error" ? event.level : "info",
    type: String(event.type ?? "note").slice(0, 60),
    message: String(event.message ?? "").slice(0, 500),
    ...(event.meta === undefined ? {} : { meta: sanitizeEventMeta(event.meta) }),
  };
  run.events = [...run.events, next].slice(-MAX_EVENTS);
  return writeRun(run);
}

export function updateRun(id: string, patch: Partial<RunJournal> | ((run: RunJournal) => Partial<RunJournal>)): RunJournal {
  const run = getRun(id);
  const changes = typeof patch === "function" ? patch(run) : patch;
  const next = { ...run, ...changes } as RunJournal;
  if (next.status && TERMINAL_STATUSES.includes(next.status) && !next.endedAt) next.endedAt = isoNow();
  if (next.status && TERMINAL_STATUSES.includes(next.status)) next.pending = null;
  return writeRun(next);
}

export function addRunResult(id: string, record: Record<string, unknown>): RunJournal {
  const run = getRun(id);
  run.results = [...run.results, record].slice(-MAX_RESULTS);
  return writeRun(run);
}

export function finishRun(id: string, status: RunStatus, patch: Partial<RunJournal> = {}): RunJournal {
  return updateRun(id, { ...patch, status, endedAt: isoNow() });
}

/** A run is a record. Remove it only when it is not active. */
export function deleteRun(id: string) {
  const run = getRun(id);
  if (ACTIVE_STATUSES.includes(run.status)) throw new StoreError(409, "run_active");
  fs.rmSync(runFile(id), { force: true });
  fs.rmSync(runLogPath(id), { force: true });
  return { removed: id };
}

export function isActive(run: RunJournal | null): boolean {
  return Boolean(run && ACTIVE_STATUSES.includes(run.status));
}

export function pidAlive(pid: number | null): boolean {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function reconcileInterrupted(): number {
  let changed = 0;
  for (const run of readJournals()) {
    if (!ACTIVE_STATUSES.includes(run.status)) continue;
    if (run.status === "starting" || !run.agent.pid || !pidAlive(run.agent.pid)) {
      updateRun(run.id, {
        status: "interrupted",
        endedAt: isoNow(),
        error: run.error ?? { reason: "portal_restarted", message: "The portal restarted while this run was active." },
      });
      changed += 1;
    }
  }
  return changed;
}
