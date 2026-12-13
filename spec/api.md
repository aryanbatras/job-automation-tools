# HTTP API

Base: `http://127.0.0.1:4311`. All responses are JSON unless noted. All routes are `runtime = "nodejs"`, `dynamic = "force-dynamic"`.

## Conventions

- Success: `200` with an object.
- Created: `201` with the created object.
- Bad input: `400` with `{ "error": "reason", "details": ... }`.
- Not found: `404`.
- Conflict: `409`.
- Preflight/disclosure/mode gate: `423` with `{ "error": "preflight_blocked" | "disclosure_required" | "authorization_required" | "run_already_active" }`.
- Server error: `500`.
- Writes require a same-origin `Origin` or `Sec-Fetch-Site` check. MCP/CLI writes may omit both.
- List endpoints never return profile values or answer values.

## Health and system

### `GET /api/health`

```json
{ "ok": true, "app": "job-automate", "version": "0.1.0", "pid": 123, "dataDir": "...", "time": 0 }
```

### `GET /api/system`

Returns doctor data:

```json
{
  "checks": [
    { "id": "node", "label": "Node.js", "status": "ok|warn|fail", "detail": "v22.15.0" },
    { "id": "python", "label": "Python venv", "status": "ok", "detail": ".venv/bin/python" },
    { "id": "preflight", "label": "Profile preflight", "status": "ok", "detail": "ready" },
    { "id": "playwright", "label": "Playwright MCP", "status": "unknown", "detail": "configured" },
    { "id": "opencode", "label": "OpenCode", "status": "ok", "detail": "v2.3.2" }
  ],
  "paths": { "dataDir": "...", "localDir": "...", "logsDir": "..." },
  "versions": { "node": "...", "portal": "0.1.0" }
}
```

### `POST /api/system/doctor`

Runs the checks fresh and returns the same shape.

### `GET /api/schema`

OpenAPI 3.1 document for agents and scripts. Includes every route below.

## Settings

### `GET /api/settings`

```json
{ "settings": { ... }, "defaults": { ... } }
```

### `PATCH /api/settings`

Accepts a partial settings object. Validates limits, mode, model, and disclosure. Returns `{ "settings": ... }`.

### `POST /api/settings/disclosure`

Marks provider disclosure accepted:

```json
{ "accepted": true }
```

Sets `disclosure.acceptedAt` to now. Idempotent.

## Preflight

### `GET /api/preflight`

Runs `profile_store.py preflight` with a 5-second timeout.

```json
{ "status": "ready", "checks": { "profile": "ok", "answerBank": "ok", "sitePolicies": "ok", "preferences": "ok" } }
```

Blocked example:

```json
{ "status": "blocked", "checks": { "profile": "incomplete" }, "missing": ["contact.phone"] }
```

`missing` contains JSON paths only, never values.

## Profile

### `GET /api/profile`

```json
{
  "profile": { ... },
  "preflight": { ... },
  "completeness": { "answered": 24, "total": 30, "sections": { "identity": "ok", "contact": "ok", "employment": "incomplete" } }
}
```

This is the only route that returns full profile values. It is never cached.

### `PUT /api/profile`

Replaces the profile object after validating:
- it is a JSON object;
- `onboarding.confirmed` is boolean;
- sensitive categories use `answered`, `prefer_not_to_disclose`, or `not_applicable`;
- no unknown top-level keys are added.

Writes atomically, makes one `profile.json.bak`, then runs preflight. Returns `{ "profile": ..., "preflight": ... }`.

### `POST /api/profile/resume`

`multipart/form-data` with `file`. Accepts `.pdf`, `.docx`, `.txt`, maximum 20 MiB. Saves to `portal/data/uploads/`, runs `ingest_resume.py`, and returns:

```json
{ "status": "extracted", "format": "pdf", "characters": 4210, "draftPath": "linkedin/content/local/resume-draft.json" }
```

`ocr_required`, `unsupported`, `too_large`, and `invalid` are `422` responses.

### `GET /api/profile/resume`

Returns the extracted draft text and metadata. Local only.

### `GET /api/profile/answers`

Returns answer bank entries and learned answers. No profile values.

### `POST /api/profile/answers`

Adds one confirmed answer. Body:

```json
{
  "question": "Are you authorized to work in India?",
  "label": "work authorization",
  "answer": "Yes",
  "source": "user confirmation",
  "sensitivity": "legal",
  "domain": null,
  "confirmed": true
}
```

Rejects `confirmed !== true`. Writes through `profile_store.py record-answer` when possible, otherwise the existing answer-bank store. Returns the entry.

### `PATCH /api/profile/answers/:id`

Edits one entry. Same confirmation requirement.

### `DELETE /api/profile/answers/:id`

Deletes one entry by ID. Requires `?confirmed=true`.

### `GET /api/profile/gaps`

Returns `field-gaps.json` and `pending-answers.json`:

```json
{ "gaps": [{ "label": "Notice period", "count": 2 }], "pending": [{ "label": "Expected salary", "status": "unanswered" }] }
```

### `GET /api/profile/suggestions`

Returns `suggestions.json`.

### `POST /api/profile/suggestions`

Starts a profile suggestion run:

```json
{ "source": "resume" }
```

Returns `{ "run": ... }`. The run uses `job-runner` with the profile prompt. It only records suggestions.

### `POST /api/profile/suggestions/:id/accept`

Accepts one suggestion. Applies `path` and `value` to the profile, sets status `accepted`, writes a backup, and runs preflight.

### `POST /api/profile/suggestions/:id/reject`

Sets status `rejected`.

## Jobs

### `GET /api/jobs`

Query: `q`, `status`, `source`, `company`, `fit`, `limit` (default 50, max 200), `offset`.

```json
{
  "items": [
    {
      "id": "linkedin-123",
      "source": "linkedin",
      "title": "Software Engineer",
      "company": "Example",
      "location": "Remote",
      "status": "discovered",
      "fit": { "score": 82, "verdict": "apply" },
      "preview": "Full listing preview…",
      "updatedAt": "..."
    }
  ],
  "total": 1,
  "facets": { "status": { "discovered": 1 }, "source": { "linkedin": 1 }, "fit": { "apply": 1 } }
}
```

### `POST /api/jobs`

Adds a job manually.

```json
{
  "url": "https://www.linkedin.com/jobs/view/123/",
  "title": "Software Engineer",
  "company": "Example",
  "location": "Remote",
  "source": "linkedin",
  "companyId": null,
  "notes": ""
}
```

LinkedIn URLs must contain a numeric job ID. Duplicate URLs or source IDs return the existing job with `200`. New jobs return `201`.

### `GET /api/jobs/:id`

Returns the full job, including description, fit, linked application, and run.

### `PATCH /api/jobs/:id`

Accepts `status`, `notes`, `fit`, `companyId`. Validates status transitions:
`discovered -> reviewing|queued|skipped|manual`, `reviewing -> queued|skipped|manual`, `queued -> applying|skipped|manual`, `applying -> applied|failed|queued`, `applied -> applied`, `failed -> queued|skipped|manual`.

### `DELETE /api/jobs/:id`

Deletes a job that has no application record. Otherwise `409`.

### `POST /api/jobs/:id/queue`

Sets status `queued` if fit verdict is `apply` or `review`. A `skip` verdict requires `{ "override": true }`.

### `POST /api/jobs/:id/apply`

Starts a single-job AI review run:

```json
{ "mode": "review", "authorized": false }
```

`mode: "auto"` is allowed only for LinkedIn and requires `authorized: true`. Returns `{ "run": ... }`.

## Runs

### `GET /api/runs`

Query: `status`, `mode`, `limit` (default 40, max 200).

Returns run summaries without full events.

### `POST /api/runs`

Start a run.

```json
{
  "mode": "review",
  "keywords": ["software engineer"],
  "maxJobs": 5,
  "maxPages": 2,
  "authorized": false,
  "jobId": null,
  "applicationId": null
}
```

Rules:
- `scrape` and `review` do not require authorization.
- `auto` requires `authorized: true`, `mode === "auto"`, a LinkedIn target, `maxJobs <= settings.limits.maxPerRun`, and `stopOnUnknown === true`.
- `submit` requires `applicationId` with `approvedAt`.
- `generic` requires `jobId` and a company source.
- `whatsapp`, `profile`, and `tracker` are started by their own endpoints.
- One active run only.
- Daily cap counts `submitted` application records with today's local date.

Returns `201 { "run": ... }`.

### `GET /api/runs/:id`

Returns the full run journal.

### `POST /api/runs/:id/stop`

Terminates the process group and sets status `stopped`. Returns `{ "run": ... }`.

### `POST /api/runs/:id/resume`

Sends a continuation prompt to the stored OpenCode session:

```json
{ "message": "The form is fixed. Re-inspect and continue." }
```

If no session ID exists, returns `409 run_not_resumable`.

### `POST /api/runs/:id/approve`

Approves the current application for submission and starts a submit run.

```json
{ "applicationId": "123", "confirmed": true }
```

Requires the application's result to be `awaiting_approval`. Sets `approvedAt`, then starts a `submit` run with the stored job ID, review token, and step token. Returns `{ "run": ... }`.

### `GET /api/runs/:id/events`

Server-Sent Events. Sends:

```text
event: run
data: { "at": "...", "level": "info", "type": "task_ready", "message": "...", "meta": {} }
```

Then a `keep-alive` comment every 15 seconds. Closes when the run is terminal and all events are sent.

### `GET /api/runs/:id/log`

Returns the raw NDJSON log as `application/x-ndjson` with `Content-Disposition: attachment`. Local only. Warns that the log may contain page text.

## Applications

### `GET /api/applications`

Query: `result`, `source`, `q`, `limit` (default 50, max 200).

```json
{
  "items": [ ... ],
  "metrics": { ... },
  "tracker": { "appliedUnder24h": 3, "count": null }
}
```

### `GET /api/applications/:id`

Returns one normalized application record and the linked job/run.

### `POST /api/applications/ingest`

Accepts an array of application records from an agent or script. Normalizes and appends, deduplicating by `id|when|result`. Returns `{ "added": [...] }`.

### `POST /api/applications/sync-tracker`

Creates or updates tracker entries for `submitted` and `already_applied` records. Returns `{ "created": 1, "updated": 0, "skipped": 0 }`.

## Tracker

### `GET /api/tracker`

Query: `status`, `source`, `q`.

### `POST /api/tracker`

Creates or merges one tracker entry. Reuses `portal/lib/tracker.js` validation.

### `PATCH /api/tracker/:id`

Updates one entry.

### `DELETE /api/tracker/:id`

Deletes one entry.

## Companies

### `GET /api/companies`

Returns companies with job counts and ATS support status.

### `POST /api/companies`

```json
{ "name": "Example", "careersUrl": "https://example.com/careers", "notes": "" }
```

Detects `domain`, `ats`, and `supported`.

### `GET /api/companies/:id`

Returns the company and its jobs.

### `PATCH /api/companies/:id`

Accepts `name`, `careersUrl`, `enabled`, `policy`, `notes`.

### `DELETE /api/companies/:id`

Deletes the company. Linked jobs keep `companyId: null`.

## WhatsApp

### `POST /api/whatsapp/read`

Starts a read-only WhatsApp run. Requires the user to have opened the channel in WhatsApp Web. Returns `{ "run": ... }`.

### `GET /api/whatsapp`

Returns `whatsapp.json` and the last run status.

### `POST /api/whatsapp/messages/:id/promote`

Creates a job from a message link.

```json
{ "url": "https://...", "title": "Backend Engineer", "company": "Example" }
```

Marks the message `promotedJobId`. Unknown domains are stored as `source: "manual"` and `status: "manual"`.

## MCP support

### `GET /api/mcp`

Returns install snippets and tool metadata:

```json
{
  "servers": [
    {
      "name": "job-automation",
      "command": "node portal/mcp/server.mjs",
      "url": "http://127.0.0.1:4311",
      "tools": ["get_status", "list_jobs", "..."]
    }
  ],
  "snippets": { "opencode": "...", "claude": "...", "cursor": "..." }
}
```

## Events

### `GET /api/events`

Global SSE for overview updates:

```text
event: change
data: { "kind": "run|job|application|profile|settings", "id": "...", "at": "..." }
```

Keep-alive every 15 seconds.

## Error shapes

```json
{ "error": "invalid_body", "details": ["url"] }
{ "error": "preflight_blocked", "details": { "status": "blocked", "missing": ["contact.phone"] } }
{ "error": "run_already_active", "details": { "runId": "run-..." } }
{ "error": "authorization_required" }
{ "error": "disclosure_required" }
{ "error": "submission_blocked", "details": { "reason": "approval_required" } }
```
