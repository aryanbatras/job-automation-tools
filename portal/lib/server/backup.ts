import fs from "node:fs";
import path from "node:path";
import { dataDir, isoNow, StoreError, writeJsonAtomic, writeTextAtomic } from "./store";

/**
 * One JSON file holds every text store under portal/data. The folder is not in
 * git, so this file is the only copy after a bad write or a lost disk.
 */
const TEXT_EXT = new Set([".json", ".ndjson", ".txt", ".md"]);
const MAX_FILE = 4 * 1024 * 1024;
const MAX_FILES = 5000;
const SKIP_DIRS = new Set(["backups", "logs"]);
// The access key and the tunnel id are secrets, not data. A backup file is
// often copied to another disk, so it never carries them.
const SKIP_FILES = new Set(["access.json", "tunnel.json"]);

interface BackupFile {
  version: 1;
  createdAt: string;
  files: Record<string, string>;
}

function walk(dir: string, base: string, out: string[]) {
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (dir === base && SKIP_DIRS.has(entry.name)) continue;
      walk(full, base, out);
    } else if (TEXT_EXT.has(path.extname(entry.name).toLowerCase()) && !SKIP_FILES.has(entry.name)) {
      out.push(path.relative(base, full));
    }
  }
}

function dataFiles(): string[] {
  const out: string[] = [];
  walk(dataDir, dataDir, out);
  return out.sort();
}

export function dataFileCount(): number {
  return dataFiles().length;
}

export function createBackup(): BackupFile {
  const files: Record<string, string> = {};
  for (const relative of dataFiles().slice(0, MAX_FILES)) {
    const full = path.join(dataDir, relative);
    try {
      if (fs.statSync(full).size > MAX_FILE) continue;
      files[relative] = fs.readFileSync(full, "utf8");
    } catch {
      // A file that vanished mid-read is simply not in this backup.
    }
  }
  return { version: 1, createdAt: isoNow(), files };
}

function safeRelative(name: string): string | null {
  const clean = name.replaceAll("\\", "/");
  if (!clean || clean.startsWith("/") || clean.includes("..")) return null;
  if (!TEXT_EXT.has(path.extname(clean).toLowerCase())) return null;
  if (SKIP_FILES.has(path.basename(clean))) return null;
  return clean;
}

/**
 * Restore a backup. The current data is saved to portal/data/backups first, so
 * a restore of the wrong file can itself be undone. Files that are not in the
 * backup stay as they are.
 */
export function restoreBackup(input: unknown) {
  const source = (input ?? {}) as Partial<BackupFile>;
  if (source.version !== 1 || !source.files || typeof source.files !== "object") {
    throw new StoreError(422, "backup_invalid");
  }
  const entries = Object.entries(source.files).slice(0, MAX_FILES);
  if (entries.length === 0) throw new StoreError(422, "backup_empty");

  const parsed: [string, string][] = [];
  for (const [name, content] of entries) {
    const relative = safeRelative(name);
    if (!relative || typeof content !== "string" || content.length > MAX_FILE) continue;
    parsed.push([relative, content]);
  }
  if (parsed.length === 0) throw new StoreError(422, "backup_invalid");

  const safety = createBackup();
  const stamp = safety.createdAt.replace(/[:.]/g, "-");
  writeJsonAtomic(path.join(dataDir, "backups", `backup-${stamp}.json`), safety);

  let restored = 0;
  for (const [relative, content] of parsed) {
    writeTextAtomic(path.join(dataDir, relative), content);
    restored += 1;
  }
  return { restored, skipped: entries.length - restored, safetyCopy: `backups/backup-${stamp}.json` };
}
