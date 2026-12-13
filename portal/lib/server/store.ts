import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

/**
 * Every path the portal touches is derived from the repository root. No route
 * ever accepts a path from a client; callers address files by fixed key or a
 * validated id.
 */
function resolveRoot(): string {
  if (process.env.JOB_AUTOMATE_ROOT) return path.resolve(process.env.JOB_AUTOMATE_ROOT);
  const cwd = process.cwd();
  return path.basename(cwd) === "portal" ? path.dirname(cwd) : cwd;
}

export const root = resolveRoot();
export const portalDir = path.join(root, "portal");
export const localDir = path.join(root, "linkedin", "content", "local");
export const dataDir = process.env.PORTAL_DATA_DIR
  ? path.resolve(process.env.PORTAL_DATA_DIR)
  : path.join(portalDir, "data");

export const dataPath = (...parts: string[]) => path.join(dataDir, ...parts);
export const localPath = (...parts: string[]) => path.join(localDir, ...parts);

export class StoreError extends Error {
  status: number;
  reason: string;
  details?: unknown;

  constructor(status: number, reason: string, details?: unknown) {
    super(reason);
    this.status = status;
    this.reason = reason;
    this.details = details;
  }
}

export const MAX_JSON_BYTES = 8 * 1024 * 1024;

export function ensureDir(directory: string) {
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
}

export function writeTextAtomic(file: string, text: string) {
  if (Buffer.byteLength(text) > MAX_JSON_BYTES) throw new StoreError(413, "file_too_large");
  ensureDir(path.dirname(file));
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporary, text, { mode: 0o600 });
    fs.renameSync(temporary, file);
    if (process.platform !== "win32") fs.chmodSync(file, 0o600);
  } catch (error) {
    try {
      fs.rmSync(temporary, { force: true });
    } catch {
      // Nothing to clean up.
    }
    throw new StoreError(500, "file_write_failed", { code: (error as NodeJS.ErrnoException).code });
  }
}

export function writeJsonAtomic(file: string, value: unknown) {
  writeTextAtomic(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function readJson<T>(file: string, fallback: T): T {
  let text: string;
  try {
    const stat = fs.statSync(file);
    if (stat.size > MAX_JSON_BYTES) throw new StoreError(413, "file_too_large");
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    if (error instanceof StoreError) throw error;
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw new StoreError(500, "file_unreadable");
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new StoreError(422, "invalid_json");
  }
}

export const text = (value: unknown, max: number) =>
  String(value == null ? "" : value).replace(/\s+/g, " ").trim().slice(0, max);

export const isoNow = () => new Date().toISOString();

// New ids read as run-13122026-0001 (date, then a four digit count). The two
// older forms are still accepted so runs already on disk keep opening.
export const RUN_ID = /^run-(?:\d{8}-\d{4}|\d{1,2}-[a-z]{3,9}-\d{4}-\d{1,4}|[a-z0-9]{1,12}-[a-f0-9]{8})$/;
export const JOB_ID = /^[a-z]+-[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
export const APPLICATION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
export const COMPANY_ID = /^company-[a-z0-9][a-z0-9-]{0,63}$/;
export const SUGGESTION_ID = /^sug-[a-z0-9]{1,12}-[a-f0-9]{8}$/;

export function assertId(value: unknown, pattern: RegExp, reason: string): string {
  const id = String(value ?? "");
  if (!pattern.test(id)) throw new StoreError(400, reason);
  return id;
}

/** Local calendar date of a run id, e.g. run-13122026-0001 -> 13122026. */
export function runDay(id: string): string | null {
  const value = String(id);
  const compact = value.match(/^run-(\d{8})-\d{4}$/);
  if (compact) return compact[1];
  const match = value.match(/^run-(\d{1,2}-[a-z]{3,9}-\d{4})-\d{1,4}$/);
  return match ? match[1] : null;
}

const pad = (value: number, size: number) => String(value).padStart(size, "0");

/**
 * Readable, ordered id: date in the person's local time, then the count of
 * runs already started that day. Example: run-13122026-0001.
 */
export function newRunId(now: Date = new Date()): string {
  const date = `${pad(now.getDate(), 2)}${pad(now.getMonth() + 1, 2)}${now.getFullYear()}`;
  let used = 0;
  try {
    for (const name of fs.readdirSync(dataPath("runs"))) {
      const match = name.match(/^run-\d{8}-(\d{4})\.json$/);
      if (match && name.startsWith(`run-${date}-`)) used = Math.max(used, Number(match[1]));
    }
  } catch {
    // No runs yet.
  }
  return `run-${date}-${pad(used + 1, 4)}`;
}
