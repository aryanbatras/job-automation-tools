# Modes and Runs

## Mode definitions

### Scrape

Purpose: discover and understand jobs without touching an application form.

Flow:
1. Run `search` for each keyword/page.
2. Record candidates and deduplicate against existing jobs and applications.
3. For each candidate up to `maxJobs`, run `goto` and read the full description.
4. Ask the model for a fit verdict against the confirmed profile.
5. Record the job, fit, reasons, gaps, and red flags.
6. Complete the run.

No `easy-apply`, `inspect`, `autofill`, `advance`, or `submit`.

### AI review

Purpose: prepare one or more applications for the user's approval.

Flow:
1. Scrape as above.
2. For each `fit.verdict = apply` candidate, in order:
   - `easy-apply` with the review token;
   - `inspect` the current step;
   - `autofill` known blanks;
   - on a red error, unknown answer, sensitive field, or unsupported control: pause the run and stop;
   - `advance` one step at a time;
   - at `ready_to_submit`: record `awaiting_approval`, pause, and stop.
3. Complete the run only when no candidate remains or the cap is reached.

The dashboard's **Approve & submit** action creates a `submit` run for that exact application.

### Auto apply

Purpose: fully automated LinkedIn Easy Apply within an explicit run authorization.

Additional rules:
- LinkedIn only.
- `authorized: true` and a stored authorization record.
- `stopOnUnknown` must be true.
- `maxJobs` must not exceed `settings.limits.maxPerRun`.
- Daily cap must not be reached.
- On `ready_to_submit`, call `submit` once, then `verify`.
- Record `submitted` only with exact-job evidence.
- On `submission_unverified`, pause and block another application.
- On any hard stop, pause and leave the form open.

Company/ATS jobs never use auto submit. The UI labels this before starting.

### Submit

Purpose: submit one already-approved application.

Inputs: `applicationId`, `jobId`, `review`, `step`.
Flow:
1. Validate `approvedAt`.
2. Run `submit`.
3. Run `verify`.
4. Record `submitted` or `submission_unverified`.
5. Complete or pause.

One click. No retry.

### Generic

Purpose: apply to a company/ATS job through the existing generic workflows.

Flow:
1. `start-application.js`.
2. `inspect-application.js`.
3. Fill only confirmed answers with the narrow Playwright tools.
4. `prepare-application.js`.
5. Stop at final review.
6. Wait for per-application approval.
7. `submit-application.js`.
8. Verify and record.

The `job-runner-generic` agent has the narrow Playwright fill/select/click tools. It never calls generic submit without an approval record.

### WhatsApp

Purpose: read the currently open channel and extract job-related messages.

Flow:
1. Run `whatsapp/read-whatsapp-channel.js`.
2. Keep only job-related messages and links.
3. Record through `record_whatsapp_messages`, including the reader's discovered channel names.
4. Complete.

Never send, reply, join, follow links, or store full channel history.

### Profile

Purpose: propose profile facts from the resume and existing profile.

Flow:
1. Read `resume-draft.json` and `profile.json`.
2. Propose only facts supported by the resume.
3. Record suggestions through `record_profile_suggestion`.
4. Never write the profile.
5. Complete.

### Tracker

Purpose: verify the LinkedIn Applied tracker count under 24 hours.

Flow:
1. Run `tracker`.
2. Record the count and evidence.
3. Complete.

## Run prompt contract

Every prompt starts with:

```text
You are the headless job-runner. You are running run <id> in <mode> mode.
Read the job-application-automation skill and docs/engine-spec.md.
Use only job-automation MCP tools and the reviewed browser task files.
Never edit files, run shell commands, fetch the web, or ask questions.
One job in flight. Stop on any unknown, red error, CAPTCHA, login, or ambiguous control.
Record every candidate, task, application, and stop through the MCP.
```

Then the mode-specific loop, caps, keywords, and current cursor.

## Run lifecycle

```text
starting
  -> running
  -> waiting_for_mcp
  -> paused | awaiting_approval | completed | stopped | failed | interrupted
```

- `starting`: journal created, process not yet spawned.
- `running`: process alive.
- `waiting_for_mcp`: a task was prepared and the agent is about to run it.
- `paused`: human action needed or a hard stop.
- `awaiting_approval`: form is at review, waiting for dashboard approval.
- `completed`: agent called `complete_run` or exited 0 after a terminal record.
- `stopped`: user stopped it.
- `failed`: spawn error, nonzero exit without a terminal record, or agent error.
- `interrupted`: portal restarted and the PID is gone.

No automatic retry. No auto-resume after restart.

## Caps

- `maxJobs`: per run, default 5, hard max 20.
- `maxPages`: per keyword, default 2, hard max 10.
- `maxPerRun`: settings cap, default 5.
- `maxPerDay`: settings cap, default 20, counted by local calendar date from `submitted` records.
- `maxFailures`: settings cap, default 2. After that many failed/unverified applications, pause the run.
- Cooldown: no automatic scheduling.

## Approval rules

- Review mode: `awaiting_approval` record; dashboard approval sets `approvedAt`; submit run uses the stored tokens.
- Auto mode: run authorization covers all LinkedIn submissions in that run, up to the cap.
- Generic mode: per-application `approvedAt` always required.
- If tokens expire or the form changed, pause. Do not re-open a different job.

## Verification rules

- `submit` always followed by `verify`.
- Evidence must be the exact job header or the Applied tracker entry for that ID.
- A generic success message, closed dialog, old cached result, or another job's status is not evidence.
- `submission_unverified` blocks another application until `verify` succeeds.
- Never click Submit twice for the same application.

## Stop and resume

- Stop kills the process group. Browser tab stays open.
- Resume sends a message to the same OpenCode session.
- If the session is gone, the dashboard keeps the job and form tokens and offers a single-job run.
- A paused run can be stopped without resuming.
