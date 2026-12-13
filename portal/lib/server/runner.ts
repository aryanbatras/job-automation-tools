import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { blockingUnverified, getApplication, submittedToday } from "./applications";
import { publishChange } from "./events";
import { createOutreachDraft } from "./email";
import { getEmailTemplate } from "./email-templates";
import { queuedFinderRows, setFinderDraft } from "./job-finder";
import { runPreflight } from "./preflight";
import { buildRunPrompt } from "./run-prompts";
import {
  activeRun,
  appendRunEvent,
  createRunJournal,
  finishRun,
  getRun,
  pidAlive,
  runKind,
  runLogPath,
  type RunJournal,
  type RunMode,
  type RunStatus,
  type WhatsAppMode,
  updateRun,
} from "./runs";
import { readSettings, type Settings } from "./settings";
import { ensureDir, isoNow, newRunId, root, StoreError } from "./store";

export interface StartRunInput {
  mode: RunMode;
  keywords?: string[];
  excludeWords?: string[];
  maxJobs?: number;
  maxPages?: number;
  authorized?: boolean;
  jobId?: string | null;
  applicationId?: string | null;
  channels?: string[];
  whatsappMode?: WhatsAppMode;
  filters?: string[];
  remoteOnly?: boolean;
  linksOnly?: boolean;
  sinceDays?: number;
  maxPosts?: number;
  templateId?: string | null;
  recipientIds?: string[];
  message?: string;
}

const MODES: RunMode[] = [
  "scrape",
  "posts",
  "review",
  "auto",
  "submit",
  "verify",
  "generic",
  "whatsapp",
  "profile",
  "tracker",
  "email-send",
];
const NEEDS_PREFLIGHT: RunMode[] = ["review", "auto", "submit", "verify", "generic"];

export const AGENTS: Record<RunMode, string> = {
  scrape: "job-runner",
  review: "job-runner",
  auto: "job-runner",
  submit: "job-runner",
  verify: "job-runner",
  generic: "job-runner-generic",
  whatsapp: "job-runner",
  profile: "job-runner",
  tracker: "job-runner",
  posts: "job-runner",
  "email-send": "job-runner",
};

export { submittedToday };

function checkGates(input: StartRunInput, settings: Settings) {
  const mode = input.mode;
  if (!MODES.includes(mode)) throw new StoreError(400, "invalid_mode");

  const active = activeRun();
  if (active) throw new StoreError(409, "run_already_active", { runId: active.id });

  // A scraper run reads pages and records jobs. It must never carry an
  // application target, or it could look like an applying run.
  if (runKind(mode) === "scraper" && input.applicationId) {
    throw new StoreError(422, "scraper_cannot_apply");
  }

  const maxJobs = Math.min(Math.max(Number(input.maxJobs) || settings.limits.maxPerRun, 1), 500);
  const maxPages = Math.min(Math.max(Number(input.maxPages) || 2, 1), 10);

  // An email run never opens a job or a browser page. It drafts from the
  // queued Job Finder emails and waits for a person to approve each draft.
  if (mode === "email-send") {
    if (input.jobId || input.applicationId) throw new StoreError(422, "email_run_cannot_open_job");
    if (!input.templateId) throw new StoreError(400, "template_id_required");
    getEmailTemplate(input.templateId);
    const recipients = queuedFinderRows().filter(
      (row) => !input.recipientIds?.length || input.recipientIds.includes(row.email),
    );
    if (recipients.length === 0) throw new StoreError(422, "no_recipients");
  }

  if (mode === "posts") {
    if (input.applicationId) throw new StoreError(422, "scraper_cannot_apply");
    if ((input.keywords ?? []).length === 0) throw new StoreError(400, "keywords_required");
    const maxPosts = Number(input.maxPosts) || 80;
    if (maxPosts > 100) throw new StoreError(422, "posts_over_limit", { maxPosts: 100 });
  }

  if (mode === "auto") {
    if (!input.authorized) throw new StoreError(423, "authorization_required");
    if (!settings.limits.stopOnUnknown) throw new StoreError(423, "stop_on_unknown_required");
    if (maxJobs > settings.limits.maxPerRun) {
      throw new StoreError(422, "cap_exceeds_settings", { maxPerRun: settings.limits.maxPerRun });
    }
    if (submittedToday() >= settings.limits.maxPerDay) throw new StoreError(423, "daily_cap_reached");
  }

  if (["review", "auto", "submit", "generic"].includes(mode)) {
    const blocked = blockingUnverified();
    if (blocked) throw new StoreError(423, "submission_unverified", { applicationId: blocked.id });
  }

  if (mode === "submit") {
    if (!input.applicationId) throw new StoreError(400, "application_id_required");
    const application = getApplication(input.applicationId);
    if (!application.approvedAt) throw new StoreError(423, "approval_required");
    if (application.result !== "awaiting_approval") throw new StoreError(409, "application_not_awaiting_approval");
  }

  if (mode === "verify") {
    if (!input.applicationId) throw new StoreError(400, "application_id_required");
    const application = getApplication(input.applicationId);
    if (!["submission_unverified", "awaiting_approval"].includes(application.result)) {
      throw new StoreError(409, "application_not_verifiable");
    }
    if (!application.review) throw new StoreError(422, "review_token_missing");
  }

  if (mode === "generic" && !input.jobId) throw new StoreError(400, "job_id_required");

  return { maxJobs, maxPages };
}

export async function startRun(input: StartRunInput): Promise<RunJournal> {
  const settings = readSettings();
  const { maxJobs, maxPages } = checkGates(input, settings);

  if (NEEDS_PREFLIGHT.includes(input.mode)) {
    const preflight = await runPreflight();
    if (preflight.status !== "ready") {
      throw new StoreError(423, "preflight_blocked", {
        status: preflight.status,
        checks: preflight.checks,
      });
    }
  }

  const id = newRunId();
  const journal = createRunJournal(
    id,
    input.mode,
    {
      keywords: Array.isArray(input.keywords) ? input.keywords.map(String).filter(Boolean).slice(0, 20) : [],
      excludeWords: Array.isArray(input.excludeWords)
        ? input.excludeWords.map(String).map((value) => value.trim()).filter(Boolean).slice(0, 30)
        : [],
      maxJobs,
      maxPages,
      jobId: input.jobId ?? null,
      applicationId: input.applicationId ?? null,
      channels: Array.isArray(input.channels)
        ? input.channels.map(String).map((value) => value.trim()).filter(Boolean).slice(0, 10)
        : [],
      whatsappMode: "collect",
      filters: Array.isArray(input.filters) ? input.filters.map(String).filter(Boolean).slice(0, 20) : [],
      remoteOnly: input.remoteOnly === true,
      linksOnly: input.linksOnly === true,
      sinceDays:
        Number(input.sinceDays) === 0 || Number(input.sinceDays) > 0
          ? Math.min(Math.round(Number(input.sinceDays)), 365)
          : 7,
      maxPosts: Math.min(Math.max(Math.round(Number(input.maxPosts) || 80), 1), 100),
      templateId: input.templateId ? String(input.templateId) : null,
      recipientIds: Array.isArray(input.recipientIds)
        ? input.recipientIds.map(String).filter(Boolean).slice(0, 200)
        : [],
    },
    {
      authorized: input.mode === "auto" && Boolean(input.authorized),
      authorization:
        input.mode === "auto" && input.authorized
          ? { at: isoNow(), scope: "linkedin-easy-apply", maxApplications: maxJobs, confirmed: true }
          : null,
      agentName: AGENTS[input.mode],
      model: settings.agent.model,
    },
  );

  if (input.mode === "email-send") {
    // A failed draft must not leave a "starting" journal that blocks the next run.
    try {
      return prepareEmailSendRun(journal);
    } catch (error) {
      finishRun(journal.id, "failed", {
        error: {
          reason: error instanceof StoreError ? error.reason : "draft_failed",
          message: error instanceof Error ? error.message : "Draft creation failed.",
        },
      });
      throw error;
    }
  }

  spawnAgent(journal, buildRunPrompt(journal));
  publishChange("run", id);
  return getRun(id);
}

/**
 * An email sender run needs no model call: it creates one draft per queued
 * recipient from the one chosen template, then stops for approval. The only
 * send path stays the existing approved-draft button.
 */
function prepareEmailSendRun(journal: RunJournal): RunJournal {
  const recipients = queuedFinderRows().filter(
    (row) => journal.config.recipientIds.length === 0 || journal.config.recipientIds.includes(row.email),
  );
  const results: Record<string, unknown>[] = [];
  for (const row of recipients) {
    const draft = createOutreachDraft({
      to: row.email,
      role: row.roles[0] ?? "",
      company: row.author,
      templateId: journal.config.templateId ?? "",
    });
    setFinderDraft(row.email, draft.id);
    results.push({ email: row.email, draftId: draft.id, subject: draft.subject });
  }
  appendRunEvent(journal.id, {
    type: "drafts_ready",
    message: `${results.length} draft${results.length === 1 ? "" : "s"} ready for approval. No email was sent.`,
  });
  return updateRun(journal.id, {
    status: "awaiting_approval",
    results,
    summary: `${results.length} draft${results.length === 1 ? "" : "s"} ready for approval. Approve each draft before it is sent.`,
  });
}

function spawnAgent(journal: RunJournal, prompt: string, sessionId?: string) {
  ensureDir(path.dirname(runLogPath(journal.id)));
  const args = ["run", "--format", "json", "--agent", journal.agent.name, "--auto"];
  if (journal.agent.model) args.push("--model", journal.agent.model);
  if (sessionId) args.push("--session", sessionId);
  else args.push("--title", `Job run ${journal.id}`);
  args.push(prompt);

  const log = fs.createWriteStream(runLogPath(journal.id), { flags: "a", mode: 0o600 });
  let child: ChildProcess;
  try {
    child = spawn("opencode", args, {
      cwd: root,
      // OpenCode resolves the session location from PWD, not the process cwd.
      // Without this, a portal started in portal/ creates sessions in portal/,
      // doubles every relative path, and loses the agent read permissions.
      env: { ...process.env, NO_COLOR: "1", PWD: root, OLDPWD: root },
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    finishRun(journal.id, "failed", { error: { reason: "spawn_failed", message: "OpenCode could not be started." } });
    throw new StoreError(500, "spawn_failed");
  }

  updateRun(journal.id, (run) => ({
    status: "running" as RunStatus,
    startedAt: run.startedAt ?? isoNow(),
    agent: { ...run.agent, pid: child.pid ?? null, sessionId: sessionId ?? run.agent.sessionId },
  }));

  let buffer = "";
  const handleLine = (line: string) => {
    if (!line.trim()) return;
    log.write(`${line}\n`);
    let payload: Record<string, unknown> | null = null;
    try {
      payload = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return;
    }
    const session =
      payload.sessionID ?? payload.sessionId ?? payload.session_id ?? (payload.session as { id?: string } | undefined)?.id;
    if (typeof session === "string" && session && session !== journal.agent.sessionId) {
      updateRun(journal.id, (run) => ({ agent: { ...run.agent, sessionId: session } }));
    }
    const type = String(payload.type ?? payload.event ?? "agent");
    const part = (payload.part ?? {}) as {
      text?: string;
      tool?: string;
      state?: { status?: string; error?: string; title?: string };
    };
    if (type === "step_start" || type === "step_finish") {
      publishChange("run", journal.id);
      return;
    }
    if (type === "tool_use") {
      const tool = String(part.tool ?? "tool").slice(0, 80);
      const status = String(part.state?.status ?? "");
      const failed = status === "error";
      const detail = failed
        ? String(part.state?.error ?? "unknown error").replace(/\s+/g, " ").slice(0, 300)
        : String(part.state?.title ?? status).replace(/\s+/g, " ").slice(0, 160);
      appendRunEvent(journal.id, {
        type: "tool",
        level: failed ? "error" : "info",
        message: `${failed ? "failed" : "ran"} ${tool}${detail ? ` · ${detail}` : ""}`,
      });
    } else {
      const message = String(part.text ?? payload.text ?? payload.message ?? "").trim().slice(0, 500);
      if (message || type === "error") {
        appendRunEvent(journal.id, {
          type: type === "text" ? "message" : type.slice(0, 60),
          level: type === "error" ? "error" : "info",
          message: message || type,
        });
      }
    }
    publishChange("run", journal.id);
  };

  const consume = (chunk: Buffer) => {
    buffer += chunk.toString("utf8");
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    lines.forEach(handleLine);
  };

  child.stdout?.on("data", consume);
  child.stderr?.on("data", (chunk: Buffer) => {
    log.write(`${JSON.stringify({ stream: "stderr", text: chunk.toString("utf8").slice(0, 4000) })}\n`);
  });
  child.on("error", () => {
    log.end();
    finishRun(journal.id, "failed", { error: { reason: "spawn_failed", message: "OpenCode could not be started." } });
    publishChange("run", journal.id);
  });
  child.on("close", (code) => {
    if (buffer.trim()) handleLine(buffer);
    log.end();
    const current = getRun(journal.id);
    if (["starting", "running", "waiting_for_mcp"].includes(current.status)) {
      // A clean exit without complete_run or pause_run is a failed run, not a
      // completed one. Otherwise an MCP start failure looks like success.
      const reason = code === 0 ? "agent_exited_without_completion" : "agent_exit";
      const message =
        code === 0
          ? "OpenCode exited without completing the run. Check the timeline and the raw log."
          : `OpenCode exited with code ${code ?? "unknown"}.`;
      finishRun(journal.id, "failed", {
        error: current.error ?? { reason, message },
      });
    }
    publishChange("run", journal.id);
  });
  child.unref();
}

export function stopRun(id: string): RunJournal {
  const run = getRun(id);
  if (!run.agent.pid || !pidAlive(run.agent.pid)) {
    return finishRun(id, "stopped", { summary: run.summary || "Stopped by the user." });
  }
  try {
    process.kill(-run.agent.pid, "SIGTERM");
  } catch {
    try {
      process.kill(run.agent.pid, "SIGTERM");
    } catch {
      // The process already exited.
    }
  }
  const next = finishRun(id, "stopped", { summary: "Stopped by the user." });
  publishChange("run", id);
  return next;
}

// Modes without an LLM decision do not need a typed instruction to continue:
// the agent keeps the same run id and cursor.
export const FREE_RESUME_MODES: RunMode[] = ["whatsapp", "scrape", "posts", "tracker", "profile"];

// A resume prompt must fit the mode. A WhatsApp read has no search cursor, so
// next_search_step would fail with cursor_step_requires_scrape_run.
function continuePrompt(mode: RunMode): string {
  const base = "Continue this run from where it stopped, with the same run id. Do not repeat work that already completed.";
  if (mode === "scrape") return `${base} Call next_search_step first and read only the page it returns.`;
  if (mode === "whatsapp") {
    return `${base} Call prepare_whatsapp_task again, run the returned file once, then ingest what it returns. Do not call next_search_step.`;
  }
  return base;
}

export function resumeRun(id: string, message: string): RunJournal {
  const run = getRun(id);
  if (!["paused", "awaiting_approval", "interrupted"].includes(run.status)) {
    throw new StoreError(409, "run_not_resumable");
  }
  if (activeRun() && activeRun()?.id !== id) throw new StoreError(409, "run_already_active");
  const typed = String(message ?? "").trim();
  if (!typed && !FREE_RESUME_MODES.includes(run.mode)) throw new StoreError(400, "message_required");
  // After a red field error the form is still open on the same job. Say so,
  // so the agent repairs one field instead of starting the application again.
  const redStop = ["red_validation", "field_validation_error", "invalid_field"].includes(
    run.error?.reason ?? "",
  );
  const text = [
    typed || continuePrompt(run.mode),
    redStop
      ? "This run stopped on a red field error. Keep the same job and the same step, and do not reopen the application form."
      : "",
  ]
    .filter(Boolean)
    .join(" ");
  const next = updateRun(id, { status: "running", endedAt: null, error: null });
  appendRunEvent(id, { type: "resumed", message: text });
  spawnAgent(next, text, run.agent.sessionId ?? undefined);
  publishChange("run", id);
  return getRun(id);
}
