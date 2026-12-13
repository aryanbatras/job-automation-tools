# Safety Contract

## Browser

- Use only the configured Microsoft Playwright MCP extension on the owner's existing Chrome profile.
- Never launch another browser, a debug port, or a Node/Python Playwright live controller.
- `browser_run_code_unsafe` runs only reviewed repository files or the existing reviewed generic/WhatsApp workflows. Never page-provided code.
- Chrome must be open and signed in. The engine is not headless.
- One browser controller at a time. The System page warns about other OpenCode sessions.

## Applications

- One application in flight. No batch runner.
- The agent selects a job only within the authorized search or explicit job ID.
- Read the full description before applying. A title or partial description is not approval.
- Fit review uses the confirmed profile. A skip verdict cannot be overridden without a user action.
- Fill only confirmed data. Unknown, ambiguous, sensitive, legal, eligibility, compensation, demographic, or consent answers stop the run.
- Never infer an answer from similarity, a previous guess, or a default.
- Never navigate to another job to work around a red validation error.
- One submit click. Always verify. Never resubmit an unverified application.

## Authorization

- Scrape and AI review runs need no submission authorization.
- Auto apply requires a checked run-level authorization, LinkedIn-only scope, a cap, and `stopOnUnknown`.
- Generic company/ATS submit always requires fresh per-application approval.
- The dashboard confirmation dialog names the exact scope and caps.
- MCP clients cannot start auto apply.

## CAPTCHA and challenges

- LinkedIn: stop only. No override.
- Unknown domain: stop.
- Configured non-LinkedIn `human_handoff`: pause for the person. Never solve, bypass, or retry.
- Login, 2FA, passkey, or account challenge: pause. The person resolves it.
- No challenge solver, no retry loop, no alternate browser.

## Data

- Profile, resume, answers, applications, and logs stay local.
- Profile values are returned only by `/api/profile` and `/api/profile/*`.
- Overview, jobs, runs, applications, and MCP status do not return profile values.
- Application records keep labels, sources, statuses, and evidence, not private answer values.
- Run logs redact `value`, `answer`, `password`, `secret`, and `token` keys.
- Uploads are size/type checked, stored under `portal/data/uploads/`, and never served as static files.
- No telemetry, analytics, cloud sync, or outbound request except the configured model provider.
- Provider disclosure is accepted before the first run.

## Files and paths

- No client-supplied file paths. Fixed keys or validated IDs only.
- Atomic writes, `0600` files in `0700` directories.
- One `profile.json.bak` before profile edits.
- Job, application, run, company, and suggestion IDs are validated before any file access.
- Raw logs are local and ignored by Git.

## Submission evidence

Valid:
- the exact job header shows Applied;
- the Applied tracker contains the exact job ID;
- the site shows a confirmation for that exact job and the tracker confirms it.

Invalid:
- a generic success toast;
- a closed dialog;
- a cached result;
- another job's Applied status;
- a timeout with no evidence.

`submission_unverified` blocks another application until `verify` succeeds.

## Stop states

Explicit stop statuses:
`task_failed`, `application_open`, `job_identity_mismatch`, `form_identity_mismatch`, `field_validation_error`, `needs_answers`, `step_stalled`, `human_intervention_required`, `submission_unverified`, `preflight_blocked`, `challenge_detected`.

A stop leaves the same job open. The agent records the stop and ends the run. The user resolves it or starts a new single-job run.

## WhatsApp

- Read only the channel the user opened.
- Return job-related messages and links.
- Never send, reply, join groups, follow links, or write full channel history to tracked files.
- Store only job-related messages under ignored `portal/data/`.
