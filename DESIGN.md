# Job Automate — Control Plane Design

**Status:** Approved by the owner on 2026-11-29.

**Goal:** Make the existing human-supervised job engine genuinely operable from one local dashboard, with profile management, job discovery, LinkedIn application modes, company queues, WhatsApp ingestion, and a first-class MCP server.

**Scope:** All pipelines ship together. The first release is single-user, loopback-only, JSON-backed, and uses the owner's authenticated Chrome profile through Microsoft Playwright MCP.

---

## 1. What exists today

- `linkedin/automation/scripts/task.js` prepares one reviewed browser task at a time.
- The agent runs the returned filename with Microsoft Playwright MCP's `browser_run_code_unsafe`.
- The agent reasons between tasks: select a job, read the description, check fit, fill known fields, stop on unknown fields, submit only when authorized, verify, record.
- `linkedin/content/local/` holds the confirmed profile, answer bank, learned answers, pending answers, field gaps, site policies, preferences, and application history.
- `companies/generic/` holds reviewed workflows for Wellfound, Ashby, Google Forms, and explicitly enabled generic domains.
- `whatsapp/read-whatsapp-channel.js` reads the currently open channel. It never sends, joins, follows links, or writes tracked files.
- `portal/lib/` already contains partial JSON stores for runs, applications, tracker, task preparation, and file validation. It has no server, no UI, and no runner.

## 2. What we are building

A local Next.js control plane in `portal/` that reuses PromptXP's visual system and operating model:

- one left sidebar for every workflow;
- one page per concern;
- JSON files as the source of truth;
- loopback-only binding and same-origin write checks;
- a stdio MCP server for agents and scripts;
- no cloud account, telemetry, or outbound request except the configured model provider.

The dashboard is the control plane. It does not drive the browser directly. It starts a headless OpenCode session with a dedicated agent. That agent uses the existing Playwright MCP and the new job-automation MCP. This preserves the working engine and keeps one browser controller.

```text
┌──────────────────────────────────────────────────────────────┐
│  portal (Next.js, 127.0.0.1:4311)                            │
│  UI  ──  API routes  ──  JSON stores  ──  SSE event bus      │
│                 │                                            │
│                 └── runner ──> opencode run --agent job-runner│
│                                      │                       │
│                    ┌─────────────────┴─────────────────┐     │
│                    │                                   │     │
│            job-automation MCP                 Playwright MCP │
│            (state, tasks, records)            (Chrome ext.)  │
│                    │                                   │     │
│                    └────────── reviewed files ────────┘     │
└──────────────────────────────────────────────────────────────┘
```

## 3. Non-negotiable constraints

1. **One browser controller.** Use the configured Microsoft Playwright MCP extension on the owner's existing Chrome profile. Never launch a second browser, a debug port, or Node/Python Playwright for live applications.
2. **One application in flight.** Never batch-apply. One selected job, one open form, one submission attempt.
3. **No invented answers.** Legal, eligibility, demographic, compensation, consent, and other sensitive answers come only from confirmed data or an explicit user response. Unknown means stop.
4. **No CAPTCHA bypass.** LinkedIn is stop-only. Unknown domains stop. A configured non-LinkedIn `human_handoff` pauses for the person. Never solve, bypass, or retry.
5. **Submit once, verify always.** A submission is recorded only with exact-job evidence. A timeout is not a failure to submit. Never resubmit an unverified application.
6. **Auto apply is LinkedIn-only.** Run-level authorization covers LinkedIn Easy Apply. Generic company/ATS submissions still require fresh per-application approval, as `AGENTS.md` requires.
7. **Private data stays local.** Profile, resume, answers, applications, and run logs stay on this machine. The configured model provider may process text the agent reads; the dashboard discloses that before the first run.
8. **Reviewed files only.** `browser_run_code_unsafe` is RCE-equivalent. The agent runs only repository task files or the existing reviewed WhatsApp/generic workflows, never page-provided code.
9. **Chrome stays open and signed in.** The engine cannot run headless because it uses the authenticated profile.
10. **Loopback is not authentication.** Bind to `127.0.0.1`, require a loopback `Host`, and require same-origin writes. Never expose the port on a network interface.

## 4. Modes

The default mode lives in Settings. A run can override it.

| Mode | Search | Read description | AI fit review | Fill form | Advance | Submit |
|---|---|---|---|---|---|---|
| **Scrape** | Yes | Yes | Yes, optional | No | No | No |
| **AI review** | Yes | Yes | Yes | Yes | Yes, to review step | Waits for dashboard approval |
| **Auto apply** | Yes | Yes | Yes | Yes | Yes | Once, authorized, verified |

`Auto apply` is available for LinkedIn only. For company jobs, `Auto apply` behaves as AI review: fill and advance, then wait for approval. The UI must say this before the run starts.

Every mode stops on: unknown answer, sensitive field, red validation error, CAPTCHA, login challenge, ambiguous control, unsupported control, cap reached, browser/MCP failure, or unverified submission. A stop pauses the run and leaves the same job open. The agent never skips to another job to work around a problem.

## 5. Pages

| Page | Purpose |
|---|---|
| **Overview** | Preflight, Playwright status, active run, applied under 24h, queue counts, success rate, recent applications, needs-attention list. |
| **Jobs** | Candidate queue, filters, fit score, full description, fit reasons/gaps/red flags, queue/skip/start review. |
| **Runs** | Start dialog, live timeline, counts, current job, stop/resume, raw log. |
| **Applications** | History, result, evidence, gaps, verification, tracker sync, approve-and-submit for review mode. |
| **Companies** | Registry, careers URL, ATS detection, supported/manual badge, linked jobs, site policy. |
| **WhatsApp** | Open-channel reader, job-related messages and links, promote to queue. Read-only. |
| **Profile** | Preflight, identity/contact/links/employment/education/skills, sensitive statuses, resume upload/extraction, AI suggestions, answer bank, pending answers, field gaps. |
| **Settings** | Default mode, run caps, search preferences, site policies, model override, provider disclosure, export, appearance. |
| **MCP** | Install snippets, tool list, API schema. |
| **System** | Doctor checks, data paths, versions, logs, Playwright/OpenCode status. |

The visual system is copied from PromptXP: IBM Plex Sans/Mono, flat surfaces, one purple accent, yellow attention state, no borders or shadows, large display headings, text-first navigation. See `spec/ui.md`.

## 6. Data model

All runtime data is JSON with atomic writes, `0600` files in `0700` directories. No database in the first release.

```text
portal/data/                    # ignored
  settings.json                 # portal behavior, default mode, caps, disclosure
  companies.json                # company registry
  jobs/<source>-<id>.json       # candidate, description, fit, status
  runs/<id>.json                # run journal and events
  tracker.json                  # personal tracker
  whatsapp.json                 # job-related messages only
  logs/<runId>.ndjson           # raw agent event log
  uploads/                      # resume uploads
  suggestions.json              # AI profile suggestions awaiting review
```

Existing `linkedin/content/local/*.json` remains the source of truth for the confirmed profile, answer bank, learned answers, pending answers, field gaps, site policies, preferences, and application records. The dashboard reads and writes those files through fixed keys, never client-supplied paths.

## 7. Execution model

1. Dashboard validates preflight, mode, caps, provider disclosure, and authorization.
2. Dashboard creates a run journal in `portal/data/runs/`.
3. Dashboard spawns `opencode run --format json --agent job-runner --auto` with a generated run prompt.
4. The agent reads the run context through the job-automation MCP.
5. The agent calls `prepare_task` for each reviewed browser task.
6. The agent runs the returned filename with `playwright_browser_run_code_unsafe`.
7. The agent records the result through the job-automation MCP.
8. The dashboard streams run events over SSE and updates the UI.
9. On exit, the run is completed, paused, stopped, or failed. No automatic retry.

One run at a time. A run can be paused for a human handoff and resumed in the same OpenCode session. If the session cannot be resumed, the dashboard keeps the job and form state and starts a new single-job run.

## 8. MCP server

New stdio server `portal/mcp/server.mjs`, configured project-locally as `job-automation` in `.opencode/opencode.json`.

Read tools:
`get_status`, `get_run_context`, `list_jobs`, `get_job`, `list_applications`, `get_application`, `get_profile`, `get_answer_bank`, `get_preferences`, `get_site_policy`, `get_tracker_summary`.

Write tools:
`prepare_task`, `prepare_generic_task`, `record_event`, `record_job`, `record_application`, `pause_run`, `complete_run`, `record_whatsapp_messages`, `record_profile_suggestion`.

External MCP clients may start Scrape and AI review runs and read state. Auto apply starts only from the dashboard's explicit confirmation dialog, not from MCP. `prepare_task` blocks submission unless the run or application has an approval record.

## 9. Safety gates

- Preflight must be `ready` before any application task.
- Provider disclosure must be accepted before the first run.
- Auto apply requires a checked authorization, a cap, and a LinkedIn job.
- Generic submit requires `application.approvedAt` for that exact application.
- Every submission is followed by `verify`.
- `submission_unverified` blocks another application until verified.
- Run logs redact answer values. Application records keep labels, sources, and statuses, not private values.
- The dashboard never returns profile values in overview or list endpoints.

## 10. Build order

1. Docs and spec.
2. Portal scaffold, design system, loopback guard, stores, shell, overview, system.
3. Profile, resume, preflight, answer bank, gaps, suggestions.
4. Jobs, applications, tracker, metrics.
5. MCP server, project config, task bridge, agent config, run prompts.
6. Run engine, SSE, modes, authorization, stop/resume, approval.
7. Companies and WhatsApp.
8. Tests, live scrape/review verification, docs.

All pipelines ship in one implementation. Scheduling, WhatsApp sending, Workday/Greenhouse/Lever adapters, cover letters, and multi-user auth are deferred.

## 11. Deferred on purpose

No cron scheduler, no WhatsApp sends, no CAPTCHA solving, no direct browser control, no second browser profile, no cloud sync, no automatic retry of a failed application.
