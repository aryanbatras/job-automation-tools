#!/usr/bin/env node
// Job Automate MCP server. stdio JSON-RPC; every tool proxies the loopback
// control plane so the portal stays the single source of truth.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const BASE = process.env.JOB_PORTAL_URL || "http://127.0.0.1:4311";
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const AUTOSTART = process.env.JOB_PORTAL_AUTOSTART !== "0";

if (!/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(BASE)) {
  process.stderr.write("job-automation MCP refuses a non-loopback JOB_PORTAL_URL\n");
  process.exit(1);
}

let starting = null;
async function ensurePortal() {
  try {
    const response = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(1500) });
    if (response.ok) return;
  } catch {
    // Not running yet.
  }
  if (!AUTOSTART) throw new Error("portal_unreachable");
  if (!starting) {
    starting = (async () => {
      const logDir = path.join(root, "portal", "data");
      fs.mkdirSync(logDir, { recursive: true, mode: 0o700 });
      const log = fs.openSync(path.join(logDir, "server.log"), "a", 0o600);
      const child = spawn("npm", ["--prefix", "portal", "run", "dev"], {
        cwd: root,
        detached: true,
        stdio: ["ignore", log, log],
        env: { ...process.env, NO_COLOR: "1" },
      });
      child.unref();
      const deadline = Date.now() + 60_000;
      while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        try {
          const response = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(1500) });
          if (response.ok) return;
        } catch {
          // Keep waiting.
        }
      }
      throw new Error("portal_start_timeout");
    })().finally(() => {
      starting = null;
    });
  }
  return starting;
}

async function call(pathname, init) {
  await ensurePortal();
  const response = await fetch(`${BASE}${pathname}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(120_000),
  });
  const text = await response.text();
  let payload;
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { error: "unreadable_response", text: text.slice(0, 500) };
  }
  if (!response.ok) {
    const error = new Error(payload?.error ?? `http_${response.status}`);
    error.payload = payload;
    error.status = response.status;
    throw error;
  }
  return payload;
}

const jsonResult = (value) => ({
  content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
  structuredContent: value,
});
const errorResult = (message) => ({ isError: true, content: [{ type: "text", text: String(message) }] });

const string = (description) => ({ type: "string", description });
const object = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });

const TOOLS = [
  {
    name: "get_status",
    description: "Preflight, active run, settings summary, daily count, and queue counts. No profile values.",
    inputSchema: object({}),
    handler: async () => {
      const [preflight, runs, settings, applications, jobs] = await Promise.all([
        call("/api/preflight"),
        call("/api/runs?limit=10"),
        call("/api/settings"),
        call("/api/applications?limit=200"),
        call("/api/jobs?limit=200"),
      ]);
      return {
        preflight,
        activeRun: runs.items.find((run) => !["completed", "stopped", "failed", "interrupted"].includes(run.status)) ?? null,
        settings: settings.settings,
        metrics: applications.metrics,
        queue: jobs.facets,
      };
    },
  },
  {
    name: "next_search_step",
    description:
      "The saved page and seen job ids for the next scrape page. Read this before any search. Never start a keyword at page 1 when its cursor is past it.",
    inputSchema: object({ runId: string("Run id") }, ["runId"]),
    handler: async ({ runId }) =>
      call(`/api/cursors/next?runId=${encodeURIComponent(runId)}`),
  },
  {
    name: "list_cursors",
    description: "Every saved search cursor: page, seen ids, exhausted mark, last run.",
    inputSchema: object({}),
    handler: async () => call("/api/cursors"),
  },
  {
    name: "get_cursor",
    description: "One cursor by source, keyword, and filters.",
    inputSchema: object(
      {
        source: { type: "string", enum: ["linkedin-search", "linkedin-posts", "whatsapp", "email"] },
        keyword: string("Search keyword"),
        filters: { type: "array", maxItems: 20, items: { type: "string" } },
      },
      ["source", "keyword"],
    ),
    handler: async ({ source, keyword, filters }) => {
      const { items } = await call("/api/cursors");
      const wanted = Array.isArray(filters) ? filters.map(String).sort() : [];
      const cursor =
        items.find(
          (item) =>
            item.source === source &&
            item.keyword.toLowerCase() === String(keyword).toLowerCase() &&
            JSON.stringify(item.filters) === JSON.stringify(wanted),
        ) ?? null;
      return { cursor };
    },
  },
  {
    name: "advance_search_cursor",
    description:
      "Save one processed scrape page: the page number, every job id on it, and exhausted=true only after two empty pages. This is the run's memory.",
    inputSchema: object(
      {
        runId: string("Run id"),
        keyword: string("Keyword of this page"),
        page: { type: "number", minimum: 1, maximum: 100 },
        seenIds: { type: "array", maxItems: 200, items: { type: "string" } },
        exhausted: { type: "boolean" },
      },
      ["runId", "keyword", "page"],
    ),
    handler: async (args) =>
      call("/api/cursors/search", { method: "POST", body: JSON.stringify(args) }),
  },
  {
    name: "get_run_context",
    description: "Run config, mode, caps, cursor, current job, and pending task. No answer values.",
    inputSchema: object({ runId: string("Run id") }, ["runId"]),
    handler: async ({ runId }) => {
      const { run } = await call(`/api/runs/${encodeURIComponent(runId)}`);
      return {
        id: run.id,
        mode: run.mode,
        status: run.status,
        authorized: run.authorized,
        authorization: run.authorization,
        config: run.config,
        cursor: run.cursor,
        pending: run.pending,
        current: run.current,
        counts: run.counts,
        error: run.error,
      };
    },
  },
  {
    name: "list_jobs",
    description: "List job candidates. Previews only.",
    inputSchema: object({
      status: string("discovered | reviewing | queued | skipped | applying | applied | failed | manual"),
      source: string("linkedin | company | whatsapp | manual"),
      fit: string("apply | review | skip"),
      unseen: { type: "boolean", description: "Only jobs with no decision yet" },
      query: string("Text search"),
      limit: { type: "number", minimum: 1, maximum: 200 },
    }),
    handler: async (args) => {
      const params = new URLSearchParams();
      for (const key of ["status", "source", "fit"]) if (args[key]) params.set(key, args[key]);
      if (args.unseen === true) params.set("unseen", "1");
      if (args.query) params.set("q", args.query);
      params.set("limit", String(args.limit ?? 20));
      return call(`/api/jobs?${params}`);
    },
  },
  {
    name: "get_job",
    description: "Full job record, including description, fit, and linked application id.",
    inputSchema: object({ id: string("Job id") }, ["id"]),
    handler: async ({ id }) => call(`/api/jobs/${encodeURIComponent(id)}`),
  },
  {
    name: "list_applications",
    description: "Application records without answer values.",
    inputSchema: object({ result: string("Result filter"), limit: { type: "number", minimum: 1, maximum: 200 } }),
    handler: async (args) => {
      const params = new URLSearchParams();
      if (args.result) params.set("result", args.result);
      params.set("limit", String(args.limit ?? 20));
      return call(`/api/applications?${params}`);
    },
  },
  {
    name: "get_application",
    description: "One application with evidence, gaps, and field statuses.",
    inputSchema: object({ id: string("Application id") }, ["id"]),
    handler: async ({ id }) => call(`/api/applications/${encodeURIComponent(id)}`),
  },
  {
    name: "get_profile",
    description: "Confirmed profile. Do not dump it into logs or unrelated output.",
    inputSchema: object({}),
    handler: async () => call("/api/profile"),
  },
  {
    name: "get_answer_bank",
    description: "Confirmed answer-bank entries.",
    inputSchema: object({}),
    handler: async () => call("/api/profile/answers"),
  },
  {
    name: "get_preferences",
    description: "Search preferences and automation policy.",
    inputSchema: object({}),
    handler: async () => call("/api/preferences"),
  },
  {
    name: "get_site_policy",
    description: "Fail-closed site policy summary. LinkedIn is always stop-only.",
    inputSchema: object({}),
    handler: async () => {
      const preflight = await call("/api/preflight");
      return { policy: { linkedin: "stop", unknownDomain: "stop", humanHandoff: "pause" }, preflight };
    },
  },
  {
    name: "get_tracker_summary",
    description: "Tracker counts and the verified Applied-under-24h count.",
    inputSchema: object({}),
    handler: async () => call("/api/tracker"),
  },
  {
    name: "prepare_task",
    description:
      "Prepare one reviewed browser task. Returns the filename to run with browser_run_code_unsafe. Blocks submit without an approval record.",
    inputSchema: object(
      {
        runId: string("Run id"),
        task: {
          type: "string",
          enum: [
            "search",
            "posts",
            "goto",
            "easy-apply",
            "inspect",
            "autofill",
            "fill",
            "advance",
            "submit",
            "verify",
            "tracker",
          ],
        },
        jobId: string("Numeric LinkedIn job id"),
        review: string("Review token"),
        step: string("Step token"),
        field: { type: "number", minimum: 1 },
        answerId: string("bank-<index> from the confirmed answer bank"),
        keyword: string("Search keyword"),
        page: { type: "number", minimum: 1 },
        limit: { type: "number", minimum: 1, maximum: 100, description: "Post reader limit" },
        sinceDays: { type: "number", minimum: 0, maximum: 365 },
      },
      ["runId", "task"],
    ),
    handler: async (args) => call("/api/tasks/prepare", { method: "POST", body: JSON.stringify(args) }),
  },
  {
    name: "prepare_generic_task",
    description: "Return the reviewed companies/generic workflow filename. Submit requires per-application approval.",
    inputSchema: object(
      {
        runId: string("Run id"),
        task: { type: "string", enum: ["start", "inspect", "prepare", "submit"] },
        jobId: string("Job id"),
      },
      ["runId", "task", "jobId"],
    ),
    handler: async ({ runId, task, jobId }) => {
      const { run } = await call(`/api/runs/${encodeURIComponent(runId)}`);
      if (!["running", "waiting_for_mcp", "starting"].includes(run.status)) {
        throw new Error("run_not_active");
      }
      const files = {
        start: "companies/generic/start-application.js",
        inspect: "companies/generic/inspect-application.js",
        prepare: "companies/generic/prepare-application.js",
        submit: "companies/generic/submit-application.js",
      };
      if (!files[task]) throw new Error("unknown_task");
      if (task === "submit") {
        if (!run.config.applicationId) throw new Error("approval_required");
        const { application } = await call(`/api/applications/${encodeURIComponent(run.config.applicationId)}`);
        if (!application.approvedAt) throw new Error("approval_required");
      }
      const absolute = path.join(root, files[task]);
      if (!fs.existsSync(absolute)) throw new Error("task_file_missing");
      return { status: "ready", task, filename: files[task], jobId };
    },
  },
  {
    name: "prepare_whatsapp_task",
    description:
      "Prepare the reviewed WhatsApp channel reader for this run. Returns a filename to run once with the Playwright browser code tool.",
    inputSchema: object({ runId: string("Run id") }, ["runId"]),
    handler: async ({ runId }) =>
      call("/api/tasks/whatsapp", { method: "POST", body: JSON.stringify({ runId }) }),
  },
  {
    name: "record_posts",
    description:
      "Save one keyword's LinkedIn posts for the Job Finder. The portal writes the markdown dump, extracts emails and roles, and applies the timeline and exclusion rules.",
    inputSchema: object(
      {
        runId: string("Run id"),
        keyword: string("Keyword that produced these posts"),
        posts: {
          type: "array",
          minItems: 1,
          maxItems: 100,
          items: { type: "object", additionalProperties: true },
        },
        sinceDays: { type: "number", minimum: 0, maximum: 365 },
        limit: { type: "number", minimum: 1, maximum: 100 },
        excludeWords: {
          type: "array",
          maxItems: 30,
          items: { type: "string" },
        },
      },
      ["runId", "keyword", "posts"],
    ),
    handler: async (args) =>
      call("/api/job-finder/posts", { method: "POST", body: JSON.stringify(args) }),
  },
  {
    name: "list_job_finder",
    description: "Job Finder emails, roles, verdicts, and the comma-separated list.",
    inputSchema: object({}),
    handler: async () => call("/api/job-finder"),
  },
  {
    name: "record_tracker_count",
    description:
      "Save the LinkedIn Applied page count from a tracker scan. This is the trusted application count.",
    inputSchema: object(
      {
        runId: string("Run id"),
        count: { type: "number", minimum: 0, maximum: 100000 },
        jobIds: { type: "array", maxItems: 500, items: { type: "string" } },
      },
      ["runId", "count"],
    ),
    handler: async (args) =>
      call("/api/applications/linkedin-count", { method: "POST", body: JSON.stringify(args) }),
  },
  {
    name: "record_event",
    description: "Append a run event. Answer, password, secret, and token keys are stripped.",
    inputSchema: object(
      {
        runId: string("Run id"),
        level: { type: "string", enum: ["info", "warn", "error"] },
        type: string("Event type"),
        message: string("Short message"),
        meta: { type: "object", additionalProperties: true },
      },
      ["runId", "message"],
    ),
    handler: async ({ runId, ...event }) =>
      call(`/api/runs/${encodeURIComponent(runId)}/events`, { method: "POST", body: JSON.stringify(event) }),
  },
  {
    name: "record_job",
    description: "Upsert one job candidate with description and fit.",
    inputSchema: object(
      {
        runId: string("Run id"),
        job: { type: "object", additionalProperties: true },
      },
      ["runId", "job"],
    ),
    handler: async ({ runId, job }) =>
      call("/api/jobs", { method: "POST", body: JSON.stringify({ ...job, runId }) }),
  },
  {
    name: "record_application",
    description: "Append one application record. Fields and questions may not contain answer values.",
    inputSchema: object(
      {
        runId: string("Run id"),
        application: { type: "object", additionalProperties: true },
      },
      ["runId", "application"],
    ),
    handler: async ({ runId, application }) =>
      call("/api/applications/ingest", {
        method: "POST",
        body: JSON.stringify({ records: [{ ...application, runId }] }),
      }),
  },
  {
    name: "pause_run",
    description: "Pause the run on a hard stop and leave the same job open.",
    inputSchema: object(
      {
        runId: string("Run id"),
        reason: string("Stop reason, snake_case"),
        message: string("What the person must fix"),
        jobId: string("Job id"),
        step: string("Form step token, for a red validation stop"),
        fieldLabel: string("Exact label of the field that reported the error"),
        errorText: string("Visible error text, without any answer value"),
        awaitingApproval: { type: "boolean" },
      },
      ["runId", "reason"],
    ),
    handler: async ({ runId, ...input }) =>
      call(`/api/runs/${encodeURIComponent(runId)}/pause`, { method: "POST", body: JSON.stringify(input) }),
  },
  {
    name: "complete_run",
    description: "Complete the run with a short summary.",
    inputSchema: object({ runId: string("Run id"), summary: string("Summary") }, ["runId"]),
    handler: async ({ runId, summary }) =>
      call(`/api/runs/${encodeURIComponent(runId)}/complete`, { method: "POST", body: JSON.stringify({ summary }) }),
  },
  {
    name: "record_whatsapp_messages",
    description: "Store job-related WhatsApp messages only. Never send or follow links.",
    inputSchema: object(
      {
        runId: string("Run id"),
        channel: string("Channel name"),
        messages: { type: "array", maxItems: 200, items: { type: "object", additionalProperties: true } },
        discovered: { type: "array", maxItems: 40, items: { type: "string" } },
      },
      ["runId", "channel", "messages"],
    ),
    handler: async ({ runId, channel, messages, discovered }) =>
      call("/api/whatsapp/ingest", {
        method: "POST",
        body: JSON.stringify({ runId, channel, messages, discovered }),
      }),
  },
  {
    name: "queue_jobs",
    description: "Queue selected jobs by id after the person confirms which ones to keep.",
    inputSchema: object(
      {
        runId: string("Run id"),
        jobIds: { type: "array", minItems: 1, maxItems: 20, items: { type: "string" } },
      },
      ["runId", "jobIds"],
    ),
    handler: async ({ jobIds }) => {
      const queued = [];
      for (const id of jobIds) {
        queued.push(await call(`/api/jobs/${encodeURIComponent(id)}/queue`, { method: "POST", body: "{}" }));
      }
      return { queued };
    },
  },
  {
    name: "record_profile_suggestion",
    description: "Write pending profile suggestions. Never writes the profile.",
    inputSchema: object(
      {
        runId: string("Run id"),
        suggestions: { type: "array", maxItems: 100, items: { type: "object", additionalProperties: true } },
      },
      ["runId", "suggestions"],
    ),
    handler: async ({ suggestions }) =>
      call("/api/profile/suggestions", { method: "POST", body: JSON.stringify({ items: suggestions }) }),
  },
  {
    name: "list_email_drafts",
    description: "List application email drafts and their approval state.",
    inputSchema: object({}),
    handler: async () => call("/api/email/drafts"),
  },
  {
    name: "send_email",
    description: "Send one approved application email. Requires a person to approve that exact draft first.",
    inputSchema: object({ draftId: string("Draft id") }, ["draftId"]),
    handler: async ({ draftId }) =>
      call(`/api/email/drafts/${encodeURIComponent(draftId)}/send`, { method: "POST", body: "{}" }),
  },
  {
    name: "prepare_gmail_task",
    description:
      "Generate the reviewed Gmail browser task for one approved draft. Run the returned filename once with the Playwright code tool, then record the verified result. Never retry a send.",
    inputSchema: object({ draftId: string("Draft id") }, ["draftId"]),
    handler: async ({ draftId }) =>
      call(`/api/email/drafts/${encodeURIComponent(draftId)}/gmail`, { method: "POST", body: "{}" }),
  },
  {
    name: "record_email_sent",
    description: "Mark one approved draft sent after the Gmail browser task returns status sent and verified.",
    inputSchema: object(
      {
        draftId: string("Draft id"),
        messageId: string("Optional Gmail message id"),
      },
      ["draftId"],
    ),
    handler: async ({ draftId, messageId }) =>
      call(`/api/email/drafts/${encodeURIComponent(draftId)}/gmail`, {
        method: "PUT",
        body: JSON.stringify(messageId ? { messageId } : {}),
      }),
  },
];

const RESOURCES = [
  {
    uri: "job-automation://api/openapi",
    name: "Job Automate API schema",
    description: "OpenAPI document for the loopback control plane.",
    mimeType: "application/json",
  },
];

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

async function handleRequest(request) {
  const { id, method, params } = request;
  try {
    if (method === "initialize") {
      const requested = params?.protocolVersion;
      return send({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: PROTOCOLS.includes(requested) ? requested : PROTOCOLS[0],
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: "job-automation", version: "0.1.0" },
          instructions:
            "Local job automation control plane. One job in flight. Auto apply is LinkedIn-only and needs run authorization. Generic submits need per-application approval. Never solve a CAPTCHA.",
        },
      });
    }
    if (method === "ping") return send({ jsonrpc: "2.0", id, result: {} });
    if (method === "tools/list") {
      return send({
        jsonrpc: "2.0",
        id,
        result: { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) },
      });
    }
    if (method === "tools/call") {
      const tool = TOOLS.find((candidate) => candidate.name === params?.name);
      if (!tool) return send({ jsonrpc: "2.0", id, result: errorResult(`unknown_tool: ${params?.name}`) });
      try {
        return send({ jsonrpc: "2.0", id, result: jsonResult(await tool.handler(params?.arguments ?? {})) });
      } catch (error) {
        const payload = error?.payload ? ` ${JSON.stringify(error.payload)}` : "";
        return send({ jsonrpc: "2.0", id, result: errorResult(`${error.message}${payload}`) });
      }
    }
    if (method === "resources/list") return send({ jsonrpc: "2.0", id, result: { resources: RESOURCES } });
    if (method === "resources/read") {
      if (params?.uri !== RESOURCES[0].uri) return send({ jsonrpc: "2.0", id, error: { code: -32602, message: "unknown_resource" } });
      const schema = await call("/api/schema");
      return send({
        jsonrpc: "2.0",
        id,
        result: { contents: [{ uri: RESOURCES[0].uri, mimeType: "application/json", text: JSON.stringify(schema) }] },
      });
    }
    return send({ jsonrpc: "2.0", id, error: { code: -32601, message: `method_not_found: ${method}` } });
  } catch (error) {
    return send({ jsonrpc: "2.0", id, error: { code: -32603, message: String(error?.message ?? error) } });
  }
}

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  const lines = buffer.split("\n");
  buffer = lines.pop() ?? "";
  for (const line of lines) {
    if (!line.trim()) continue;
    let request;
    try {
      request = JSON.parse(line);
    } catch {
      continue;
    }
    if (request.id === undefined) continue;
    void handleRequest(request);
  }
});
process.stdin.on("end", () => process.exit(0));
