# Data Model

All JSON is UTF-8, two-space indented, atomically replaced, `0600` in `0700` directories. Dates are ISO 8601 strings. IDs are stable and URL-safe.

## Portal data

### `portal/data/settings.json`

```json
{
  "version": 1,
  "defaultMode": "review",
  "limits": {
    "maxPerRun": 5,
    "maxPerDay": 20,
    "maxFailures": 2,
    "stopOnUnknown": true
  },
  "agent": {
    "name": "job-runner",
    "model": null,
    "steps": 120
  },
  "disclosure": {
    "acceptedAt": null
  },
  "updatedAt": "2026-11-29T00:00:00.000Z"
}
```

Validation:
- `defaultMode` is `scrape`, `review`, or `auto`.
- `maxPerRun` is an integer 1–20.
- `maxPerDay` is an integer 1–100.
- `maxFailures` is an integer 0–10.
- `stopOnUnknown` is a boolean and must be `true` for auto apply.
- `agent.model` is `null` or `provider/model[#variant]`.
- `disclosure.acceptedAt` is `null` or an ISO timestamp.

### `portal/data/jobs/<source>-<id>.json`

```json
{
  "version": 1,
  "id": "linkedin-123456789",
  "source": "linkedin",
  "sourceJobId": "123456789",
  "url": "https://www.linkedin.com/jobs/view/123456789/",
  "title": "Software Engineer",
  "company": "Example",
  "location": "Remote, India",
  "workplace": "remote",
  "employmentType": "full-time",
  "postedAt": "2026-11-28",
  "easyApply": true,
  "description": "Full listing text.",
  "descriptionFetchedAt": "2026-11-29T00:00:00.000Z",
  "fit": {
    "score": 82,
    "verdict": "apply",
    "reasons": ["Matches confirmed stack."],
    "gaps": ["No Kubernetes evidence."],
    "redFlags": [],
    "model": "provider/model",
    "scoredAt": "2026-11-29T00:00:00.000Z"
  },
  "status": "discovered",
  "runId": null,
  "applicationId": null,
  "companyId": null,
  "notes": "",
  "createdAt": "2026-11-29T00:00:00.000Z",
  "updatedAt": "2026-11-29T00:00:00.000Z"
}
```

Rules:
- `id` is `${source}-${sourceJobId}` for LinkedIn, `${source}-${slug}` otherwise.
- `source` is `linkedin`, `company`, `whatsapp`, or `manual`.
- `workplace` is `remote`, `hybrid`, `onsite`, or `unknown`.
- `status` is `discovered`, `reviewing`, `queued`, `skipped`, `applying`, `applied`, `failed`, or `manual`.
- `fit.score` is 0–100 or `null`.
- `fit.verdict` is `apply`, `skip`, or `review`.
- A job with `fit.verdict = "skip"` cannot be queued without an explicit user override.
- Duplicate URLs or source IDs update the existing job, never create a second row.
- Description text is stored only in the job file. List endpoints return a 240-character preview.

### `portal/data/companies.json`

```json
{
  "version": 1,
  "updatedAt": "2026-11-29T00:00:00.000Z",
  "items": [
    {
      "id": "company-example",
      "name": "Example",
      "domain": "example.com",
      "careersUrl": "https://example.com/careers",
      "ats": "greenhouse",
      "supported": false,
      "enabled": true,
      "policy": { "captcha": "stop" },
      "notes": "",
      "lastActivityAt": null,
      "createdAt": "2026-11-29T00:00:00.000Z",
      "updatedAt": "2026-11-29T00:00:00.000Z"
    }
  ]
}
```

ATS detection is deterministic from the careers URL or domain:
`greenhouse.io`, `lever.co`, `ashbyhq.com`, `myworkdayjobs.com`/`workday.com`, `wellfound.com`, `docs.google.com/forms`, otherwise `generic` or `unknown`.

Supported in the first release: `wellfound`, `ashby`, `google-forms`, and explicitly enabled generic domains. `greenhouse`, `lever`, `workday`, and `unknown` are marked manual.

### `portal/data/runs/<id>.json`

```json
{
  "version": 1,
  "id": "run-mabc1234-1a2b3c4d",
  "mode": "review",
  "engine": "agent",
  "executor": "opencode",
  "status": "starting",
  "authorized": false,
  "authorization": null,
  "config": {
    "keywords": ["software engineer"],
    "maxJobs": 5,
    "maxPages": 2,
    "jobId": null,
    "applicationId": null
  },
  "agent": {
    "name": "job-runner",
    "sessionId": null,
    "model": null,
    "pid": null,
    "logPath": "portal/data/logs/run-....ndjson"
  },
  "cursor": {
    "keywordIndex": 0,
    "pageIndex": 0,
    "jobId": null
  },
  "pending": null,
  "current": null,
  "counts": {
    "searches": 0,
    "candidates": 0,
    "reviewed": 0,
    "attempted": 0,
    "submitted": 0,
    "unverified": 0,
    "skipped": 0,
    "failed": 0,
    "cycles": 0
  },
  "results": [],
  "events": [],
  "error": null,
  "createdAt": "2026-11-29T00:00:00.000Z",
  "startedAt": "2026-11-29T00:00:00.000Z",
  "updatedAt": "2026-11-29T00:00:00.000Z",
  "endedAt": null
}
```

Run statuses:
`starting`, `running`, `waiting_for_mcp`, `paused`, `awaiting_approval`, `completed`, `stopped`, `failed`, `interrupted`.

Run modes:
`scrape`, `review`, `auto`, `submit`, `generic`, `whatsapp`, `profile`, `tracker`.

`pending`:
```json
{
  "task": "goto",
  "requestId": "uuid",
  "filename": "linkedin/automation/dist/tasks/goto-uuid.js",
  "jobId": "123",
  "expiresAt": "2026-11-29T00:05:00.000Z"
}
```

`authorization`:
```json
{
  "at": "2026-11-29T00:00:00.000Z",
  "scope": "linkedin-easy-apply",
  "maxApplications": 5,
  "confirmed": true
}
```

Events are bounded to 300, results to 400. Each event:
```json
{ "at": "...", "level": "info|warn|error", "type": "run_started|task_ready|task_result|job_recorded|application_recorded|paused|completed", "message": "...", "meta": {} }
```

### `portal/data/tracker.json`

Reuse `portal/lib/tracker.js`:
```json
{
  "version": 1,
  "updatedAt": "...",
  "entries": [
    {
      "id": "job-...",
      "company": "Example",
      "role": "Software Engineer",
      "location": "Remote",
      "remote": "remote",
      "source": "linkedin",
      "sourceJobId": "123456789",
      "url": "https://...",
      "compensation": "",
      "postedAt": "2026-11-28",
      "status": "applied",
      "appliedAt": "...",
      "followUpDate": "",
      "nextAction": "",
      "requirements": "",
      "techStack": [],
      "interviewRound": "",
      "priority": "medium",
      "notes": "",
      "rejectionReason": "",
      "createdAt": "...",
      "updatedAt": "..."
    }
  ]
}
```

### `portal/data/whatsapp.json`

Only job-related messages and links. Never full channel history.

```json
{
  "version": 1,
  "updatedAt": "...",
  "channel": "Channel name",
  "capturedAt": "...",
  "messages": [
    {
      "id": "wa-...",
      "at": "2026-11-29T00:00:00.000Z",
      "sender": "Sender",
      "text": "Hiring for backend engineer: https://...",
      "links": [{ "url": "https://...", "label": "Apply" }],
      "jobRelated": true,
      "promotedJobId": null
    }
  ]
}
```

### `portal/data/suggestions.json`

```json
{
  "version": 1,
  "updatedAt": "...",
  "items": [
    {
      "id": "sug-...",
      "path": "employment.items[0].company",
      "value": "Example",
      "source": "resume",
      "reason": "Resume lists this employer.",
      "confidence": "high",
      "status": "pending",
      "createdAt": "...",
      "reviewedAt": null
    }
  ]
}
```

Accepted suggestions write to `profile.json` only after the user clicks Accept. Rejected suggestions stay for audit.

## Existing local data

### `linkedin/content/local/profile.json`

Authoritative confirmed profile. The dashboard edits it section by section. The Python validator is authoritative for preflight. The portal runs `profile_store.py preflight` after writes and reports `missing` paths, never values.

### `linkedin/content/local/answer-bank.json`

Confirmed reusable answers. Each entry keeps question, normalized label, answer, source, `userConfirmed`, sensitivity, and optional domain scope. The dashboard may add or edit entries only with an explicit confirmation checkbox.

### `linkedin/content/local/preferences.json`

Search keywords, location, geoId, remote/easy-apply/date filters, page and application caps, experience levels, target include/exclude patterns, resume file, and policy. The dashboard edits this through the fixed `preferences` key with existing validation.

### `linkedin/content/local/site-policies.json`

Fail-closed CAPTCHA policy. LinkedIn is always `stop`. Generic domains require `application: "generic"` and `enabled: true`.

### `linkedin/content/local/applications.json` and `applications/<id>.json`

Application history. New records add:

```json
{
  "runId": "run-...",
  "source": "linkedin",
  "review": "uuid",
  "step": "uuid",
  "approvedAt": null,
  "verifiedAt": null,
  "evidence": "",
  "fit": { "score": 82, "verdict": "apply" },
  "fields": [
    { "label": "Email", "source": "confirmed_profile", "status": "filled", "required": true }
  ]
}
```

`fields` never contains an answer value. `questions` keeps labels and statuses, not private values.

## ID and path rules

- Run ID: `^run-[a-z0-9]{1,12}-[a-f0-9]{8}$`.
- Job ID: `^[a-z]+-[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$`.
- Application ID: `^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`.
- Company ID: `^company-[a-z0-9][a-z0-9-]{0,63}$`.
- Suggestion ID: `^sug-[a-z0-9]{1,12}-[a-f0-9]{8}$`.
- No client-supplied path is accepted. Every file is addressed by a fixed key or a validated ID.
