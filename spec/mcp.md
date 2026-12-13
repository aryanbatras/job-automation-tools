# Job Automation MCP

## Server

- Path: `portal/mcp/server.mjs`.
- Transport: stdio, JSON-RPC 2.0, one JSON object per line.
- Protocol versions: `2025-11-25`, `2025-06-18`, `2025-03-26`, `2024-11-05`.
- Base URL: `process.env.JOB_PORTAL_URL || "http://127.0.0.1:4311"`.
- Autostart: if the portal is down, start `npm --prefix portal run dev` detached and wait up to 60 seconds. Set `JOB_PORTAL_AUTOSTART=0` to disable.
- Log: `portal/data/server.log`.
- Resource: `job-automation://api/openapi` returns `/api/schema`.

Project config `.opencode/opencode.json`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "job-automation": {
        "type": "local",
        "command": ["node", "portal/mcp/server.mjs"],
        "environment": {
          "JOB_PORTAL_URL": "http://127.0.0.1:4311"
        }
      }
    }
  }
}
```

## Tools

### `get_status`

No arguments. Returns preflight, active run, settings summary, daily count, and queue counts. No profile values.

### `get_run_context`

```json
{ "runId": "run-..." }
```

Returns the run config, mode, caps, cursor, current job, pending task, and the paths the agent may read. No answer values.

### `list_jobs`

```json
{ "status": "discovered", "source": "linkedin", "fit": "apply", "query": "", "limit": 20 }
```

Returns previews only.

### `get_job`

```json
{ "id": "linkedin-123" }
```

Returns the full job, description, fit, and linked application ID.

### `list_applications`

```json
{ "result": "submitted", "limit": 20 }
```

Returns normalized records without answer values.

### `get_application`

```json
{ "id": "123" }
```

Returns one record, evidence, gaps, and fields.

### `get_profile`

No arguments. Returns the confirmed profile. The agent must not dump it into logs or unrelated output.

### `get_answer_bank`

No arguments. Returns confirmed answer-bank entries and learned answers.

### `get_preferences`

No arguments. Returns search preferences and policy.

### `get_site_policy`

No arguments. Returns the fail-closed site policy.

### `get_tracker_summary`

No arguments. Returns local tracker counts and the last verified LinkedIn under-24h count.

### `prepare_task`

```json
{
  "runId": "run-...",
  "task": "goto",
  "jobId": "123",
  "review": null,
  "step": null,
  "field": null,
  "answerId": null,
  "keyword": null,
  "page": null
}
```

Returns:

```json
{
  "status": "ready",
  "task": "goto",
  "requestId": "uuid",
  "filename": "linkedin/automation/dist/tasks/goto-uuid.js",
  "expiresAt": "..."
}
```

Rules:
- `task` is one of `search`, `goto`, `easy-apply`, `inspect`, `autofill`, `fill`, `advance`, `submit`, `verify`, `tracker`.
- The run must exist, be active, and match the task mode.
- Application tasks require preflight `ready`.
- `submit` requires a run authorization for auto mode or an application `approvedAt` for review/generic.
- `fill` requires `answerId` from the confirmed answer bank. The MCP writes the temporary answer file, never the agent.
- Only one pending task per run. A new `prepare_task` clears an expired pending task; an unexpired one returns `409 task_already_pending`.
- The MCP spawns `task.js`, reads the first JSON line, returns it, and keeps the child alive for `search`/`autofill` data serving.
- The MCP validates the returned filename is under `linkedin/automation/dist/tasks/`.

### `prepare_generic_task`

```json
{
  "runId": "run-...",
  "task": "start|inspect|prepare|submit",
  "jobId": "company-example-123"
}
```

Returns the reviewed `companies/generic/*.js` filename. `submit` requires `application.approvedAt`.

### `record_event`

```json
{
  "runId": "run-...",
  "level": "info",
  "type": "task_result",
  "message": "Opened job 123.",
  "meta": {}
}
```

Appends to the run journal and emits SSE. Rejects `value`, `answer`, `password`, `secret`, and `token` keys in `meta`.

### `record_job`

```json
{
  "runId": "run-...",
  "job": {
    "id": "linkedin-123",
    "source": "linkedin",
    "sourceJobId": "123",
    "url": "https://...",
    "title": "Software Engineer",
    "company": "Example",
    "location": "Remote",
    "workplace": "remote",
    "easyApply": true,
    "description": "...",
    "fit": {
      "score": 82,
      "verdict": "apply",
      "reasons": [],
      "gaps": [],
      "redFlags": []
    }
  }
}
```

Upserts the job. Validates IDs, URLs, and fit bounds.

### `record_application`

```json
{
  "runId": "run-...",
  "application": {
    "id": "123",
    "job": "Software Engineer",
    "company": "Example",
    "location": "Remote",
    "url": "https://...",
    "result": "awaiting_approval",
    "reason": "Ready for review.",
    "gaps": [],
    "questions": [],
    "review": "uuid",
    "step": "uuid",
    "fields": []
  }
}
```

Appends to the application history. `fields` may contain labels, sources, statuses, and required flags. It must not contain values.

### `pause_run`

```json
{ "runId": "run-...", "reason": "field_validation_error", "message": "Phone field is invalid.", "jobId": "123" }
```

Sets status `paused` or `awaiting_approval`, stores the reason, emits SSE, and tells the agent to stop.

### `complete_run`

```json
{ "runId": "run-...", "summary": "Collected 4 jobs; 2 suitable." }
```

Sets status `completed`, writes the summary, emits SSE.

### `record_whatsapp_messages`

```json
{
  "runId": "run-...",
  "channel": "Job Alerts",
  "messages": [
    {
      "at": "...",
      "sender": "Sender",
      "text": "Hiring backend engineer https://...",
      "links": [{ "url": "https://...", "label": "Apply" }]
    }
  ],
  "discovered": ["Job Alerts", "Remote Roles"]
}
```

Keeps only job-related messages and links. `discovered` is optional: it stores the channel names the reader saw so the next read can offer them as checkboxes. Rejects full-channel payloads over 200 messages.

### `record_profile_suggestion`

```json
{
  "runId": "run-...",
  "suggestions": [
    {
      "path": "employment.items[0].company",
      "value": "Example",
      "source": "resume",
      "reason": "Resume lists this employer.",
      "confidence": "high"
    }
  ]
}
```

Writes pending suggestions. Never writes the profile.

## External client restrictions

- `start_run` is not exposed to MCP clients. Runs start from the dashboard or `POST /api/runs`.
- Auto apply cannot be started by an MCP tool.
- `prepare_task` for `submit` checks the approval record.
- MCP write tools are local-only. The server refuses non-loopback `JOB_PORTAL_URL`.

## Agent permissions

`.opencode/agents/job-runner.md`:

```yaml
---
description: Headless job automation runner. Uses only the job-automation MCP and reviewed browser task files.
mode: primary
hidden: true
steps: 120
permissions:
  - action: "*"
    resource: "*"
    effect: deny
  - action: read
    resource: "linkedin/**"
    effect: allow
  - action: read
    resource: "docs/**"
    effect: allow
  - action: read
    resource: "spec/**"
    effect: allow
  - action: read
    resource: ".opencode/skills/**"
    effect: allow
  - action: skill
    resource: "job-application-automation"
    effect: allow
  - action: job-automation_*
    resource: "*"
    effect: allow
  - action: playwright_browser_run_code_unsafe
    resource: "*"
    effect: allow
---
```

`.opencode/agents/job-runner-generic.md` adds only:

```yaml
  - action: playwright_browser_click
    resource: "*"
    effect: allow
  - action: playwright_browser_type
    resource: "*"
    effect: allow
  - action: playwright_browser_select_option
    resource: "*"
    effect: allow
  - action: playwright_browser_file_upload
    resource: "*"
    effect: allow
  - action: playwright_browser_snapshot
    resource: "*"
    effect: allow
```

Denied for both: shell, edit, webfetch, websearch, subagents, questions, external directories.
