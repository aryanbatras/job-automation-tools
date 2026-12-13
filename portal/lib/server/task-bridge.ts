import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { getApplication } from "./applications";
import { getJob } from "./jobs";
import { publishChange } from "./events";
import { getRun, updateRun, type RunJournal } from "./runs";
import { localDir, root, StoreError, writeJsonAtomic } from "./store";

export const TASK_IDS = new Set([
  "search",
  "goto",
  "easy-apply",
  "inspect",
  "autofill",
  "fill",
  "advance",
  "submit",
  "verify",
  "tracker",
  "posts",
]);

const APPLICATION_TASKS = new Set(["easy-apply", "inspect", "autofill", "fill", "advance", "submit"]);
const TOKEN = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const JOB = /^[1-9]\d{0,19}$/;

/**
 * The portal stores a LinkedIn job as `linkedin-<numeric id>`. Browser tasks
 * take only the numeric id, so accept either form and hand the task the
 * numeric part.
 */
export function numericLinkedInJobId(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  const match = /(?:^|[-_])([1-9]\d{0,19})$/.exec(raw);
  const id = match?.[1] ?? (/^[1-9]\d{0,19}$/.test(raw) ? raw : "");
  return JOB.test(id) ? id : null;
}

const globalStore = globalThis as unknown as { __jobTaskChildren?: Map<string, ChildProcess> };
const children = (globalStore.__jobTaskChildren ??= new Map<string, ChildProcess>());

const taskScript = path.join(root, "linkedin", "automation", "scripts", "task.js");
const tasksDir = path.resolve(root, "linkedin", "automation", "dist", "tasks");

export interface PrepareTaskInput {
  runId: string;
  task: string;
  jobId?: string | null;
  review?: string | null;
  step?: string | null;
  field?: number | null;
  answerId?: string | null;
  keyword?: string | null;
  page?: number | null;
  limit?: number | null;
  sinceDays?: number | null;
}

function argsFor(input: PrepareTaskInput, answerFile?: string): string[] {
  const task = input.task;
  if (!TASK_IDS.has(task)) throw new StoreError(400, "unknown_task");
  const args = [task];
  const add = (flag: string, value: unknown) => {
    if (value === undefined || value === null || value === "") return;
    args.push(flag, String(value));
  };
  if (task === "search") {
    add("--keyword", input.keyword);
    add("--page", input.page ?? 1);
    return args;
  }
  if (task === "tracker") return args;
  if (task === "posts") {
    add("--keyword", input.keyword);
    add("--limit", input.limit ?? 80);
    add("--since-days", input.sinceDays ?? 7);
    return args;
  }
  if (!JOB.test(String(input.jobId ?? ""))) throw new StoreError(400, "numeric_job_id_required");
  add("--job-id", input.jobId);
  if (task === "verify") {
    add("--review", input.review);
    return args;
  }
  if (["easy-apply", "inspect", "autofill"].includes(task)) {
    add("--review", input.review);
    return args;
  }
  add("--review", input.review);
  add("--step", input.step);
  if (task === "fill") {
    add("--field", input.field);
    add("--answer-file", answerFile);
  }
  return args;
}

function answerFileFor(answerId: string): string {
  const match = String(answerId).match(/^bank-(\d{1,4})$/);
  if (!match) throw new StoreError(400, "invalid_answer_id");
  const index = Number(match[1]);
  let bank: { entries?: Record<string, unknown>[] };
  try {
    bank = JSON.parse(fs.readFileSync(path.join(localDir, "answer-bank.json"), "utf8"));
  } catch {
    throw new StoreError(422, "answer_bank_unreadable");
  }
  const entry = bank.entries?.[index];
  if (!entry) throw new StoreError(404, "answer_not_found");
  const label = String(entry.label ?? entry.question ?? "");
  const value = entry.value ?? entry.answer;
  if (!label || value === undefined || value === null || String(value).trim() === "") {
    throw new StoreError(422, "answer_incomplete");
  }
  const file = path.join(localDir, `answer-${randomUUID()}.json`);
  writeJsonAtomic(file, { label, value, source: "confirmed_answer_bank", confirmed: true });
  return file;
}

export function checkSubmitAllowed(run: RunJournal, applicationId: string | null) {
  if (run.mode === "auto" && run.authorized && run.authorization) {
    if (run.counts.submitted >= run.authorization.maxApplications) {
      throw new StoreError(423, "cap_reached", { maxApplications: run.authorization.maxApplications });
    }
    return;
  }
  if (!applicationId) throw new StoreError(423, "approval_required");
  const application = getApplication(applicationId);
  if (!application.approvedAt) throw new StoreError(423, "approval_required");
}

export async function prepareTask(input: PrepareTaskInput) {
  if (!input || typeof input !== "object") throw new StoreError(400, "invalid_body");
  const run = getRun(String(input.runId ?? ""));
  if (!["running", "waiting_for_mcp", "starting"].includes(run.status)) {
    throw new StoreError(409, "run_not_active", { status: run.status });
  }
  if (!TASK_IDS.has(input.task)) throw new StoreError(400, "unknown_task");
  if (APPLICATION_TASKS.has(input.task) && !["review", "auto", "submit", "generic"].includes(run.mode)) {
    throw new StoreError(409, "task_not_allowed_in_mode", { mode: run.mode, task: input.task });
  }
  // A post reader belongs to the posts run only; no other mode may ask for it.
  if (input.task === "posts" && run.mode !== "posts") {
    throw new StoreError(409, "task_not_allowed_in_mode", { mode: run.mode, task: input.task });
  }
  if (input.task === "submit") checkSubmitAllowed(run, run.config.applicationId);
  let jobId = input.jobId;
  if (jobId) {
    const numeric = numericLinkedInJobId(jobId);
    if (!numeric) throw new StoreError(400, "numeric_job_id_required");
    getJob(`linkedin-${numeric}`);
    jobId = numeric;
  }
  if (input.review && !TOKEN.test(String(input.review))) throw new StoreError(400, "invalid_review_token");
  if (["advance", "submit"].includes(input.task) && !TOKEN.test(String(input.step ?? ""))) {
    throw new StoreError(400, "invalid_step_token");
  }

  const answerFile = input.task === "fill" ? answerFileFor(String(input.answerId ?? "")) : undefined;
  const args = argsFor({ ...input, jobId }, answerFile);

  const result = await new Promise<{ payload: Record<string, unknown> | null; child: ChildProcess | null }>((resolve) => {
    const child = spawn(process.execPath, [taskScript, ...args], {
      cwd: root,
      env: { ...process.env, NO_COLOR: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let settled = false;
    const finish = (payload: Record<string, unknown> | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ payload, child: payload?.status === "ready" ? child : null });
      if (payload?.status !== "ready") child.kill("SIGTERM");
    };
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      finish({ status: "blocked", reason: "task_prepare_timeout" });
    }, 20_000);
    timer.unref?.();
    child.stdout?.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
      const line = stdout.split("\n").find((candidate) => candidate.trim().startsWith("{"));
      if (line) {
        try {
          finish(JSON.parse(line));
        } catch {
          // Wait for the rest of the line.
        }
      }
    });
    child.on("error", () => finish({ status: "blocked", reason: "task_prepare_failed" }));
    child.on("close", () => {
      if (settled) return;
      const line = stdout.trim().split("\n").filter(Boolean).pop();
      try {
        finish(line ? JSON.parse(line) : { status: "blocked", reason: "task_prepare_unreadable" });
      } catch {
        finish({ status: "blocked", reason: "task_prepare_unreadable" });
      }
    });
  });

  if (!result.payload || result.payload.status !== "ready") {
    throw new StoreError(422, String(result.payload?.reason ?? "task_prepare_failed"), result.payload ?? undefined);
  }

  const filename = String(result.payload.filename ?? "");
  const absolute = path.resolve(root, filename);
  if (!absolute.startsWith(`${tasksDir}${path.sep}`)) throw new StoreError(422, "task_path_rejected");
  if (!fs.existsSync(absolute)) throw new StoreError(422, "task_file_missing");

  const requestId = String(result.payload.requestId ?? "");
  if (result.child) {
    const previous = children.get(run.id);
    if (previous && previous !== result.child) previous.kill("SIGTERM");
    children.set(run.id, result.child);
    result.child.on("close", () => {
      if (children.get(run.id) === result.child) children.delete(run.id);
    });
  }

  updateRun(run.id, {
    status: "waiting_for_mcp",
    pending: {
      task: input.task,
      requestId,
      filename,
      jobId: input.jobId ?? null,
      expiresAt: String(result.payload.expiresAt ?? ""),
    },
  });
  publishChange("run", run.id);

  return {
    status: "ready",
    task: input.task,
    requestId,
    filename,
    expiresAt: result.payload.expiresAt,
    ...(result.payload.dataUrl ? { dataUrl: result.payload.dataUrl, dataToken: result.payload.dataToken } : {}),
  };
}

const whatsappReader = path.join(root, "whatsapp", "read-whatsapp-channel.js");
const whatsappTasks = path.join(root, "whatsapp", "tasks");

export function prepareWhatsAppTask(runId: string) {
  const run = getRun(String(runId ?? ""));
  if (run.mode !== "whatsapp") {
    throw new StoreError(409, "task_not_allowed_in_mode", { mode: run.mode, task: "whatsapp" });
  }
  if (!["running", "waiting_for_mcp", "starting"].includes(run.status)) {
    throw new StoreError(409, "run_not_active", { status: run.status });
  }
  let source = "";
  try {
    source = fs.readFileSync(whatsappReader, "utf8").trim().replace(/;\s*$/, "");
  } catch {
    throw new StoreError(422, "whatsapp_reader_missing");
  }
  if (!/^async\s*\(/.test(source)) throw new StoreError(422, "whatsapp_reader_invalid");

  const requestId = randomUUID();
  const filename = path.join("whatsapp", "tasks", `wa-${run.id}-${requestId.slice(0, 8)}.js`);
  const absolute = path.join(root, filename);
  fs.mkdirSync(whatsappTasks, { recursive: true, mode: 0o700 });
  const sinceDays = Number(run.config.sinceDays) > 0 ? Number(run.config.sinceDays) : 0;
  const options = {
    runId: run.id,
    channels: run.config.channels,
    filters: run.config.filters,
    remoteOnly: run.config.remoteOnly,
    linksOnly: run.config.linksOnly,
    // The reader only scrolls back to this date. 0 means the visible window.
    since: sinceDays > 0 ? new Date(Date.now() - sinceDays * 86_400_000).toISOString() : null,
    sinceDays,
  };
  const body = `// Generated by the portal from whatsapp/read-whatsapp-channel.js. Do not edit.\nasync (page) => (${source})(page, ${JSON.stringify(options)})`;
  fs.writeFileSync(absolute, body, { mode: 0o600 });

  const expiresAt = new Date(Date.now() + 120_000).toISOString();
  updateRun(run.id, {
    status: "waiting_for_mcp",
    pending: { task: "whatsapp", requestId, filename, jobId: null, expiresAt },
  });
  publishChange("run", run.id);
  return {
    status: "ready",
    task: "whatsapp",
    requestId,
    filename,
    expiresAt,
    channels: run.config.channels,
    filters: run.config.filters,
    whatsappMode: run.config.whatsappMode,
    remoteOnly: run.config.remoteOnly,
    linksOnly: run.config.linksOnly,
    sinceDays,
  };
}

export function clearRunTasks(runId: string) {
  const child = children.get(runId);
  if (child) child.kill("SIGTERM");
  children.delete(runId);
}
