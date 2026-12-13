import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { root } from "./store";

export interface PreflightResult {
  status: "ready" | "blocked" | "error";
  checks: Record<string, string>;
  missing?: string[];
  detail?: string;
}

const script = path.join(root, "linkedin", "automation", "scripts", "profile_store.py");
const venv = path.join(root, ".venv", "bin", "python");

export const pythonPath = () => (fs.existsSync(venv) ? venv : "python3");

function run(args: string[], timeoutMs: number): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve) => {
    execFile(pythonPath(), [script, ...args], { cwd: root, timeout: timeoutMs, maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => {
      const code = error && typeof (error as { code?: unknown }).code === "number" ? (error as { code: number }).code : error ? 1 : 0;
      resolve({ stdout: String(stdout ?? ""), stderr: String(stderr ?? ""), code });
    });
  });
}

export async function runPreflight(): Promise<PreflightResult> {
  if (!fs.existsSync(script)) return { status: "error", checks: {}, detail: "profile_store_missing" };
  const result = await run(["preflight"], 5000);
  const line = result.stdout.trim().split("\n").filter(Boolean).pop();
  if (!line) return { status: "error", checks: {}, detail: result.code === 0 ? "preflight_empty" : "preflight_failed" };
  try {
    const parsed = JSON.parse(line) as PreflightResult;
    if (!parsed || typeof parsed !== "object" || !parsed.checks) {
      return { status: "error", checks: {}, detail: "preflight_invalid" };
    }
    return parsed;
  } catch {
    return { status: "error", checks: {}, detail: "preflight_unreadable" };
  }
}

export async function profileStatus(): Promise<{ status: string; missing: string[] }> {
  if (!fs.existsSync(script)) return { status: "unknown", missing: [] };
  const result = await run(["profile-status"], 5000);
  const line = result.stdout.trim().split("\n").filter(Boolean).pop();
  if (!line) return { status: "unknown", missing: [] };
  try {
    const parsed = JSON.parse(line) as { status?: string; missing?: string[] };
    return { status: String(parsed.status ?? "unknown"), missing: Array.isArray(parsed.missing) ? parsed.missing : [] };
  } catch {
    return { status: "unknown", missing: [] };
  }
}

export const storeScript = script;
