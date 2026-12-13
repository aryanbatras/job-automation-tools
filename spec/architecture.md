# Architecture

## Repository layout

```text
DESIGN.md                         approved product and system design
PLAN.md                           implementation plan
spec/                             implementation contract
portal/
  app/                            Next.js App Router pages and API routes
  components/                     shell, pages, and UI primitives
  lib/                            server stores, validation, runner, bridges
  lib/client/                     browser-side fetch helpers
  mcp/server.mjs                  stdio job-automation MCP server
  prompts/                        generated run prompt templates
  data/                           ignored runtime JSON, logs, uploads
  package.json                    nested app manifest
  middleware.ts                   loopback and same-origin guard
.opencode/
  agents/job-runner.md            headless LinkedIn/WhatsApp/profile agent
  agents/job-runner-generic.md    company-site agent, per-job submit approval
  opencode.json                   project MCP server config
  skills/job-application-automation/SKILL.md
linkedin/                         existing engine, content, and tests
companies/generic/                existing company workflows
whatsapp/                         existing read-only channel workflow
```

`portal/` is a nested app with its own dependencies. The repository root keeps the existing engine scripts and tests. Root scripts proxy to the portal:

```json
{
  "portal": "npm --prefix portal run dev",
  "portal:build": "npm --prefix portal run build",
  "portal:start": "npm --prefix portal run start",
  "mcp:jobs": "node portal/mcp/server.mjs"
}
```

## Runtime

- Next.js 15 App Router, React 19, Tailwind 4.
- Node.js 22.15 or newer.
- Portal binds to `127.0.0.1:4311`.
- All API routes use `runtime = "nodejs"` and `dynamic = "force-dynamic"`.
- No database. JSON stores use atomic writes and owner-only permissions.
- SSE streams run and overview events from a process-local event bus.

## Execution flow

1. The user starts a run from the dashboard.
2. `POST /api/runs` validates:
   - preflight is `ready`;
   - provider disclosure is accepted;
   - no other run is active;
   - the mode is allowed for the selected source;
   - auto apply has explicit authorization and a cap;
   - daily cap is not reached.
3. The run journal is written with status `starting`.
4. The runner spawns:

   ```sh
   opencode run --format json --agent job-runner --auto --title "Job run <id>" "<prompt>"
   ```

   A company run uses `job-runner-generic`. A profile suggestion run uses `job-runner` with a profile prompt. A WhatsApp run uses `job-runner` with a WhatsApp prompt.
5. The runner captures stdout/stderr into `portal/data/logs/<runId>.ndjson` and parses JSON lines for display.
6. The agent calls `get_run_context` through the job-automation MCP.
7. The agent calls `prepare_task`; the MCP spawns the reviewed task script and returns the filename.
8. The agent calls `playwright_browser_run_code_unsafe` with that filename.
9. The agent calls `record_task_result` or `record_application` with the bounded result.
10. The dashboard reads the run journal and SSE events.
11. On process exit, the runner finalizes the run if the agent did not.

The dashboard never opens a browser. The agent never edits files or runs shell commands. All state changes go through the job-automation MCP.

## One browser controller

The configured Playwright MCP extension is the only browser controller. The dashboard does not start another MCP client. If another OpenCode session is using the extension, the run can fail with a browser busy error. The System page warns the user to keep one browser controller active.

Chrome must be open and signed in. The engine cannot run headless.

## One run at a time

`portal/data/runs/` may contain many finished runs. Only one run may be active:

```text
starting | running | waiting_for_mcp | paused | awaiting_approval
```

A second start returns `409 run_already_active`. A submit run is a separate run only after the review run has ended.

## Failure recovery

- Portal restart: runs with a dead PID and a non-terminal status become `interrupted`. No automatic resume.
- Agent crash: run becomes `failed`. The browser tab may stay open. The dashboard shows the job ID and instructs the user to inspect it.
- Browser/MCP failure: the agent calls `pause_run` with a reason. The run stays paused.
- Unknown answer or red validation: the agent pauses and leaves the same form open. It never opens another job.
- Unverified submission: run pauses with `submission_unverified`. Another application is blocked until `verify` succeeds.
- Stop: the runner terminates the process group. The run becomes `stopped`. The browser tab is not closed by the dashboard.

## Security boundaries

- Loopback `Host` check on every request.
- Same-origin check on every write.
- No client-supplied file paths. Fixed keys only.
- Job, application, run, company, and suggestion IDs are validated before file access.
- Profile values are returned only by `/api/profile` and `/api/profile/*`.
- Run events reject or redact keys named `value`, `answer`, `password`, `secret`, or `token`.
- Raw logs are local, ignored, and `0600`.
- No outbound request except the configured OpenCode model provider.

## Reused code

- `portal/lib/runs.js`: run journal primitives, extended.
- `portal/lib/applications.js`: application history normalization and metrics, extended.
- `portal/lib/tracker.js`: personal tracker, extended.
- `portal/lib/json-files.js`: fixed-key JSON file access and validation, extended.
- `portal/lib/task-bridge.js`: argument construction, replaced by the MCP task bridge.
- PromptXP design tokens, fonts, and UI primitives, copied under MIT.
