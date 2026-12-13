import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { dataDir, ensureDir, localDir, root, StoreError, writeTextAtomic } from "./store";
import { pythonPath } from "./preflight";

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const FORMATS: Record<string, string> = { ".pdf": "pdf", ".docx": "docx", ".txt": "txt" };
const script = path.join(root, "linkedin", "automation", "scripts", "ingest_resume.py");
const draftFile = path.join(localDir, "resume-draft.json");

export interface ResumeDraft {
  version: 1;
  sourceName: string;
  format: string;
  extractedAt: string;
  sourcePath?: string;
  text: string;
  characterCount: number;
}

export async function extractResume(fileName: string, bytes: Buffer) {
  const extension = path.extname(fileName).toLowerCase();
  const format = FORMATS[extension];
  if (!format) throw new StoreError(422, "resume_format_unsupported");
  if (bytes.length > MAX_UPLOAD_BYTES) throw new StoreError(422, "resume_too_large");
  if (bytes.length === 0) throw new StoreError(422, "resume_empty");
  if (!fs.existsSync(script)) throw new StoreError(500, "resume_ingest_missing");

  const uploadDir = path.join(dataDir, "uploads");
  ensureDir(uploadDir);
  const target = path.join(uploadDir, `${Date.now().toString(36)}-${randomUUID().slice(0, 8)}${extension}`);
  fs.writeFileSync(target, bytes, { mode: 0o600 });

  const result = await new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    execFile(
      pythonPath(),
      [script, target],
      { cwd: root, timeout: 30_000, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        const code = error && typeof (error as { code?: unknown }).code === "number" ? (error as { code: number }).code : error ? 1 : 0;
        resolve({ code, stdout: String(stdout ?? ""), stderr: String(stderr ?? "") });
      },
    );
  });

  if (result.code !== 0) {
    fs.rmSync(target, { force: true });
    throw new StoreError(422, "resume_unreadable");
  }
  const line = result.stdout.trim().split("\n").filter(Boolean).pop();
  let parsed: { status?: string; format?: string; characterCount?: number } = {};
  try {
    parsed = JSON.parse(line ?? "{}");
  } catch {
    throw new StoreError(422, "resume_unreadable");
  }
  if (parsed.status === "ocr_required") throw new StoreError(422, "ocr_required");
  if (parsed.status === "empty") throw new StoreError(422, "resume_empty");
  if (parsed.status !== "ok") throw new StoreError(422, "resume_unreadable");

  // Remember where the picked PDF now lives, so the resume page can show the
  // exact file the parser read.
  try {
    const draft = readResumeDraft();
    if (draft) {
      writeResumeDraft({ ...draft, sourcePath: path.relative(root, target) });
    }
  } catch {
    // The draft stays usable without the path.
  }

  return {
    status: "extracted" as const,
    format: parsed.format ?? format,
    characters: parsed.characterCount ?? 0,
    draftPath: path.relative(root, draftFile),
  };
}

export function readResumeDraft(): ResumeDraft | null {
  try {
    return JSON.parse(fs.readFileSync(draftFile, "utf8")) as ResumeDraft;
  } catch {
    return null;
  }
}

/** Only used by tests and the suggestion run; never exposed through a list route. */
export function writeResumeDraft(draft: ResumeDraft) {
  writeTextAtomic(draftFile, `${JSON.stringify(draft, null, 2)}\n`);
}
