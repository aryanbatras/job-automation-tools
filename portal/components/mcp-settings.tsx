import { StatusDot } from "@/components/status-dot";

export interface McpStatus {
  playwright: { configured: boolean; agent: boolean };
  server: { configured: boolean; file: boolean };
  recent: { id: string; mode: string; status: string; browserNote: string }[];
}

const BROWSER_TOOLS = [
  "browser_navigate",
  "browser_snapshot",
  "browser_click",
  "browser_type",
  "browser_select_option",
  "browser_file_upload",
  "browser_run_code_unsafe",
];

const SERVER_TOOLS = [
  "get_status",
  "get_run_context",
  "list_jobs",
  "get_job",
  "list_applications",
  "get_application",
  "get_profile",
  "get_answer_bank",
  "get_preferences",
  "get_site_policy",
  "get_tracker_summary",
  "prepare_task",
  "prepare_generic_task",
  "prepare_whatsapp_task",
  "record_event",
  "record_job",
  "record_application",
  "pause_run",
  "complete_run",
  "record_whatsapp_messages",
  "queue_jobs",
  "record_profile_suggestion",
  "list_email_drafts",
  "prepare_gmail_task",
  "record_email_sent",
];

export function McpSettings({ status }: { status: McpStatus }) {
  const playwrightReady = status.playwright.configured && status.playwright.agent;
  const serverReady = status.server.configured && status.server.file;

  return (
    <div className="space-y-3">
      <section className="rounded-2xl bg-card px-5 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-title font-semibold">Playwright browser MCP</h2>
          <StatusDot tone={playwrightReady ? "good" : "warn"}>
            {playwrightReady ? "configured" : "not configured"}
          </StatusDot>
        </div>
        <p className="mt-1 max-w-prose text-label text-muted-foreground">
          This is the only way the engine touches a browser. It attaches to the Chrome profile you already use.
          The portal cannot open that connection from here, so the live state shows up on the next run.
        </p>
        <ul className="mt-3 grid gap-1 text-label sm:grid-cols-2">
          <li className="flex items-center gap-2">
            <StatusDot tone={status.playwright.configured ? "good" : "warn"}>OpenCode config</StatusDot>
            {status.playwright.configured ? "playwright entry found" : "no playwright entry"}
          </li>
          <li className="flex items-center gap-2">
            <StatusDot tone={status.playwright.agent ? "good" : "warn"}>Runner agent</StatusDot>
            {status.playwright.agent ? ".opencode/agents job-runner" : "runner agent missing"}
          </li>
        </ul>
        <p className="mt-3 text-caption text-muted-foreground">Allowed browser tools</p>
        <ul className="mt-1 flex flex-wrap gap-1.5">
          {BROWSER_TOOLS.map((tool) => (
            <li key={tool} className="rounded-md bg-secondary px-2 py-1 font-mono text-micro">
              {tool}
            </li>
          ))}
        </ul>
        <p className="mt-3 max-w-prose text-caption text-muted-foreground">
          The agent never writes browser code. It runs one reviewed workflow file returned by the portal. A CAPTCHA,
          login challenge, unknown answer, or red validation stops the run. LinkedIn is always stop-only.
        </p>
      </section>

      <section className="rounded-2xl bg-card px-5 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-title font-semibold">Job automation MCP server</h2>
          <StatusDot tone={serverReady ? "good" : "warn"}>{serverReady ? "available" : "missing"}</StatusDot>
        </div>
        <ul className="mt-3 grid gap-1 text-label sm:grid-cols-2">
          <li className="flex items-center gap-2">
            <StatusDot tone={status.server.configured ? "good" : "warn"}>OpenCode config</StatusDot>
            {status.server.configured ? "job-automation entry found" : "no job-automation entry"}
          </li>
          <li className="flex items-center gap-2">
            <StatusDot tone={status.server.file ? "good" : "bad"}>Server file</StatusDot>
            {status.server.file ? "portal/mcp/server.mjs" : "server file missing"}
          </li>
        </ul>
        <p className="mt-3 text-caption text-muted-foreground">
          Loopback only. It cannot start an auto run. {SERVER_TOOLS.length} tools exposed:
        </p>
        <ul className="mt-1 flex flex-wrap gap-1.5">
          {SERVER_TOOLS.map((tool) => (
            <li key={tool} className="rounded-md bg-secondary px-2 py-1 font-mono text-micro">
              {tool}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl bg-card px-5 py-4">
        <h2 className="text-title font-semibold">Last browser activity</h2>
        {status.recent.length === 0 ? (
          <p className="mt-2 text-label text-muted-foreground">No runs yet.</p>
        ) : (
          <ul className="mt-2 space-y-1 text-label">
            {status.recent.map((run) => (
              <li key={run.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-secondary px-3 py-2">
                <span className="font-mono text-caption">{run.id}</span>
                <span className="text-caption text-muted-foreground">{run.mode}</span>
                <StatusDot tone={run.status === "completed" ? "good" : ["failed", "stopped"].includes(run.status) ? "bad" : "warn"}>
                  {run.status.replaceAll("_", " ")}
                </StatusDot>
                <span className="min-w-0 flex-1 truncate text-caption text-muted-foreground">{run.browserNote}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
