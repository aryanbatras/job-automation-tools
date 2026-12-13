# Job Automate Control Plane Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a local Next.js control plane that runs the existing job engine through a dedicated OpenCode agent and a new MCP server, with profile, jobs, runs, applications, companies, WhatsApp, settings, and system pages.

**Architecture:** A nested Next.js app in `portal/` reuses PromptXP's design system and JSON-store patterns. The dashboard starts headless `opencode run` sessions; those sessions use the job-automation MCP for state and task preparation and the existing Playwright MCP for browser work. One application is in flight, auto apply is LinkedIn-only with run-level authorization, and generic company submits keep per-application approval.

**Tech Stack:** Next.js 15, React 19, Tailwind 4, Radix UI primitives, lucide-react, Node.js 22.15+, JSON files, SSE, Node test runner or Vitest, existing Python/Node engine tests.

**Spec:** `DESIGN.md` and `spec/`

**Recent status (2026-12-12):** Phase 1 and Phase 2 are built. Run kinds, search cursors, LinkedIn count, red-error stops, the LinkedIn Job Finder (posts, emails, copy-all), and the email sender drafts are in place. See `docs/superpowers/plans/2026-12-12-runs-memory-and-linkedin-job-finder.md`. Portal typecheck, tests, and build pass. The live posts read returned a small first batch (4 posts), not 50-100 yet.

## Global Constraints

- Bind the portal to `127.0.0.1:4311`; require a loopback `Host` and same-origin writes.
- Use only the configured Microsoft Playwright MCP extension on the owner's existing Chrome profile. Never launch another browser, debug port, or live Node/Python Playwright controller.
- One application in flight. No batch runner. One submit click, always followed by `verify`.
- Auto apply is LinkedIn-only and requires explicit run authorization, a cap, and `stopOnUnknown`.
- Generic company/ATS submissions require fresh per-application approval.
- Never infer legal, eligibility, demographic, compensation, consent, or other sensitive answers. Unknown means stop.
- Never solve or bypass a CAPTCHA. LinkedIn is stop-only. Unknown domains stop.
- Profile, resume, answers, applications, and logs stay local. Provider disclosure is accepted before the first run.
- No client-supplied file paths. Fixed keys or validated IDs only.
- Atomic writes, `0600` files in `0700` directories. `portal/data/` is ignored.
- No outbound request except the configured OpenCode model provider.
- All existing tests must keep passing.
- Every task ends with a focused test or a verification command.

## Review Focus

1. **Red validation error:** pause, keep the same job, never open another. Pin in Task 7.
2. **Submit timeout:** record `submission_unverified`, block another application. Pin in Task 8.
3. **Lookalike job URL:** reject without navigation. Pin in Task 4.
4. **Answer value in a log or application record:** reject or redact. Pin in Tasks 7 and 8.
5. **Two start requests racing:** only one run starts. Pin in Task 7.

---

### Task 1: Portal scaffold and design system

**Files:**
- Create: `portal/package.json`, `portal/tsconfig.json`, `portal/next.config.ts`, `portal/postcss.config.mjs`, `portal/components.json`, `portal/next-env.d.ts`
- Create: `portal/app/layout.tsx`, `portal/app/globals.css`, `portal/app/fonts/*`
- Create: `portal/middleware.ts`, `portal/lib/utils.ts`, `portal/lib/http.ts`, `portal/lib/client/api.ts`
- Create: `portal/components/ui/*`, `portal/components/primitives.tsx`, `portal/components/logo.tsx`, `portal/components/theme.tsx`, `portal/components/navigation-label.tsx`, `portal/components/copy-block.tsx`, `portal/components/copy-flash.tsx`
- Create: `portal/components/workspace-frame.tsx`, `portal/components/shell.tsx`
- Modify: root `package.json`, `.gitignore`
- Test: `portal/lib/utils.test.ts`

**Interfaces:**
- Produces `Container`, `Measure`, `Button`, `Badge`, `Card`, `Dialog`, `Tabs`, `Input`, `SelectField`, `Skeleton`, `Tooltip`, `Toaster`.
- Produces `WorkspaceFrame` with the Job Automate navigation and theme toggle.
- Produces `apiGet`, `apiSend`, `copyText`.
- Produces `json`, `fail`, `num`, `bool` HTTP helpers.

- [ ] **Step 1: Create the nested manifest** with Next 15, React 19, Tailwind 4, Radix, lucide, clsx, tailwind-merge, class-variance-authority, sonner. Add `dev`, `build`, `start`, `typecheck`, `test` scripts.
- [ ] **Step 2: Copy PromptXP fonts and design tokens** into `portal/app/fonts` and `portal/app/globals.css`. Rename the wordmark to Job Automate.
- [ ] **Step 3: Add the loopback middleware** with the PromptXP host/origin rules.
- [ ] **Step 4: Add UI primitives and shell** with the navigation from `spec/ui.md`.
- [ ] **Step 5: Run `npm --prefix portal install`, `npm --prefix portal run typecheck`, and `npm --prefix portal run build`.**
- [ ] **Step 6: Commit** `feat: scaffold job automation portal`.

### Task 2: Settings, system, preflight, and overview data

**Files:**
- Create: `portal/lib/server/settings.ts`, `portal/lib/server/preflight.ts`, `portal/lib/server/system.ts`, `portal/lib/server/events.ts`
- Create: `portal/app/api/health/route.ts`, `portal/app/api/settings/route.ts`, `portal/app/api/settings/disclosure/route.ts`, `portal/app/api/preflight/route.ts`, `portal/app/api/system/route.ts`, `portal/app/api/system/doctor/route.ts`, `portal/app/api/events/route.ts`
- Create: `portal/app/(dashboard)/page.tsx`, `portal/app/(dashboard)/system/page.tsx`
- Test: `portal/lib/server/settings.test.ts`, `portal/lib/server/preflight.test.ts`

**Interfaces:**
- Produces `readSettings()`, `patchSettings(patch)`, `DEFAULT_SETTINGS`.
- Produces `runPreflight()` returning `{ status, checks, missing }`.
- Produces `doctor()` returning checks and paths.
- Produces `publishChange(kind, id)` and `subscribeChanges(listener)`.

- [ ] **Step 1: Write failing tests** for default settings, invalid mode, cap bounds, disclosure, and preflight parsing.
- [ ] **Step 2: Implement the settings store** with atomic writes and validation from `spec/data-model.md`.
- [ ] **Step 3: Implement preflight** by spawning `.venv/bin/python linkedin/automation/scripts/profile_store.py preflight` with a 5-second timeout, parsing JSON, never logging values.
- [ ] **Step 4: Implement the system doctor** for Node, Python, preflight, Playwright config, OpenCode version, and paths.
- [ ] **Step 5: Implement the overview and system pages** with the status strip, needs-attention list, queue counts, fit bars, and recent applications placeholder.
- [ ] **Step 6: Run tests, typecheck, and build.**
- [ ] **Step 7: Commit** `feat: add portal settings and system status`.

### Task 3: Profile, resume, answer bank, gaps, and suggestions

**Files:**
- Create: `portal/lib/server/profile.ts`, `portal/lib/server/resume.ts`, `portal/lib/server/suggestions.ts`
- Create: `portal/app/api/profile/route.ts`, `portal/app/api/profile/resume/route.ts`, `portal/app/api/profile/answers/route.ts`, `portal/app/api/profile/answers/[id]/route.ts`, `portal/app/api/profile/gaps/route.ts`, `portal/app/api/profile/suggestions/route.ts`, `portal/app/api/profile/suggestions/[id]/accept/route.ts`, `portal/app/api/profile/suggestions/[id]/reject/route.ts`
- Create: `portal/app/(dashboard)/profile/page.tsx`, `portal/components/profile/*`
- Test: `portal/lib/server/profile.test.ts`, `portal/lib/server/suggestions.test.ts`

**Interfaces:**
- Produces `readProfile()`, `writeProfile(profile)`, `profileCompleteness(profile)`, `applySuggestion(path, value)`.
- Produces `extractResume(file)` returning status/count only.
- Produces `readSuggestions()`, `writeSuggestions(items)`.

- [ ] **Step 1: Write failing tests** for sensitive status validation, backup creation, suggestion path application, and rejection of answer values in non-profile routes.
- [ ] **Step 2: Implement profile read/write** with one `.bak`, atomic write, and a post-write preflight.
- [ ] **Step 3: Implement resume upload** with 20 MiB/type checks, private storage, and `ingest_resume.py`.
- [ ] **Step 4: Implement answer-bank add/edit/delete** with `confirmed: true` required.
- [ ] **Step 5: Implement suggestions** and the accept/reject flow. Accept writes the profile only after the click.
- [ ] **Step 6: Build the profile page** with sections, status chips, completeness, resume card, suggestions, answer bank, pending answers, and gaps.
- [ ] **Step 7: Run tests, typecheck, and build.**
- [ ] **Step 8: Commit** `feat: add profile management and suggestions`.

### Task 4: Jobs, companies, applications, and tracker stores

**Files:**
- Create: `portal/lib/server/jobs.ts`, `portal/lib/server/companies.ts`, `portal/lib/server/applications.ts`, `portal/lib/server/tracker.ts`, `portal/lib/server/whatsapp.ts`
- Modify: `portal/lib/applications.js`, `portal/lib/tracker.js`, `portal/lib/json-files.js`
- Test: `portal/lib/server/jobs.test.ts`, `portal/lib/server/companies.test.ts`, `portal/lib/server/applications.test.ts`, `portal/lib/server/whatsapp.test.ts`

**Interfaces:**
- Produces `parseJobUrl(url)`, `upsertJob(input)`, `listJobs(filters)`, `getJob(id)`, `patchJob(id, patch)`, `deleteJob(id)`.
- Produces `readCompanies()`, `upsertCompany(input)`, `deleteCompany(id)`, `detectAts(url)`.
- Produces `normalizeApplication(record)`, `readApplications()`, `appendApplications(records)`, `applicationMetrics()`.
- Produces `readWhatsApp()`, `writeWhatsApp(store)`, `promoteMessage(id, input)`.

- [ ] **Step 1: Write failing tests** for LinkedIn URL parsing, lookalike host rejection, duplicate upsert, status transitions, ATS detection, application dedupe, and WhatsApp promotion.
- [ ] **Step 2: Implement job storage** with per-job files, previews, fit validation, and dedupe.
- [ ] **Step 3: Implement company storage** and ATS detection.
- [ ] **Step 4: Implement application normalization** that preserves existing records, adds run/source/approval/evidence/fields, and rejects answer values.
- [ ] **Step 5: Implement tracker wrappers** and WhatsApp storage.
- [ ] **Step 6: Run tests.**
- [ ] **Step 7: Commit** `feat: add job, company, and application stores`.

### Task 5: Jobs, applications, companies, WhatsApp, and tracker APIs

**Files:**
- Create: `portal/app/api/jobs/route.ts`, `portal/app/api/jobs/[id]/route.ts`, `portal/app/api/jobs/[id]/queue/route.ts`, `portal/app/api/jobs/[id]/apply/route.ts`
- Create: `portal/app/api/applications/route.ts`, `portal/app/api/applications/[id]/route.ts`, `portal/app/api/applications/ingest/route.ts`, `portal/app/api/applications/sync-tracker/route.ts`
- Create: `portal/app/api/tracker/route.ts`, `portal/app/api/tracker/[id]/route.ts`
- Create: `portal/app/api/companies/route.ts`, `portal/app/api/companies/[id]/route.ts`
- Create: `portal/app/api/whatsapp/route.ts`, `portal/app/api/whatsapp/read/route.ts`, `portal/app/api/whatsapp/messages/[id]/promote/route.ts`
- Create: `portal/app/api/schema/route.ts`
- Test: `portal/app/api/jobs.test.ts`, `portal/app/api/applications.test.ts`

**Interfaces:**
- Consumes Task 4 stores.
- Produces every route in `spec/api.md`.
- `POST /api/jobs/:id/apply` creates a run through the Task 7 runner interface `startRun(config)`.

- [ ] **Step 1: Write failing route tests** for job creation, lookalike URL rejection, application ingest dedupe, tracker sync, and WhatsApp promotion.
- [ ] **Step 2: Implement job routes** with filters, facets, and status transitions.
- [ ] **Step 3: Implement application and tracker routes.**
- [ ] **Step 4: Implement company and WhatsApp routes.**
- [ ] **Step 5: Implement `/api/schema`** with the OpenAPI document.
- [ ] **Step 6: Run tests, typecheck, and build.**
- [ ] **Step 7: Commit** `feat: add job and application APIs`.

### Task 6: MCP server, project config, and agent permissions

**Files:**
- Create: `portal/mcp/server.mjs`, `portal/mcp/tools.mjs`, `portal/mcp/client.mjs`
- Create: `.opencode/opencode.json`, `.opencode/agents/job-runner.md`, `.opencode/agents/job-runner-generic.md`
- Create: `portal/lib/server/task-bridge.ts`
- Modify: root `package.json`, `AGENTS.md`
- Test: `portal/mcp/server.test.mjs`

**Interfaces:**
- Produces the MCP tools from `spec/mcp.md`.
- Produces `prepareTask(runId, task, params)` returning `{ status, requestId, filename, expiresAt }`.
- Produces `prepareGenericTask(runId, task, jobId)`.

- [ ] **Step 1: Write failing MCP tests** for initialize, tools/list, invalid task, submit without approval, and non-loopback URL.
- [ ] **Step 2: Implement the MCP JSON-RPC loop** and the tool registry.
- [ ] **Step 3: Implement `prepare_task`** by spawning `task.js`, reading the first JSON line, validating the filename, and keeping data-serving children alive.
- [ ] **Step 4: Implement `prepare_generic_task`** and approval checks.
- [ ] **Step 5: Add project MCP config and agent permission files.**
- [ ] **Step 6: Run `opencode mcp list` and the MCP tests.**
- [ ] **Step 7: Commit** `feat: add job automation MCP and runner agents`.

### Task 7: Run store, runner, prompts, and SSE

**Files:**
- Create: `portal/lib/server/runs.ts`, `portal/lib/server/runner.ts`, `portal/lib/server/run-prompts.ts`, `portal/lib/server/run-events.ts`
- Modify: `portal/lib/runs.js`
- Create: `portal/prompts/scrape.md`, `portal/prompts/review.md`, `portal/prompts/auto.md`, `portal/prompts/submit.md`, `portal/prompts/generic.md`, `portal/prompts/whatsapp.md`, `portal/prompts/profile.md`, `portal/prompts/tracker.md`
- Test: `portal/lib/server/runs.test.ts`, `portal/lib/server/runner.test.ts`

**Interfaces:**
- Produces `startRun(config)` returning a run journal.
- Produces `stopRun(id)`, `resumeRun(id, message)`, `approveRun(id, applicationId)`, `getRun(id)`, `listRuns(filters)`.
- Produces `appendRunEvent(id, event)` and `sanitizeEventMeta(meta)`.
- Produces the SSE stream.

- [ ] **Step 1: Write failing tests** for one-active-run, auto authorization, LinkedIn-only auto, daily cap, status transitions, event redaction, and submit-unverified blocking.
- [ ] **Step 2: Implement the run store** with validation and atomic writes.
- [ ] **Step 3: Implement the runner** that spawns `opencode run --format json --agent <name> --auto`, captures logs, parses session ID, and finalizes on exit.
- [ ] **Step 4: Implement run prompts** with the safety contract, caps, keywords, and mode loops.
- [ ] **Step 5: Implement SSE** and the global change bus.
- [ ] **Step 6: Run tests.**
- [ ] **Step 7: Commit** `feat: add run engine and SSE`.

### Task 8: Run APIs and approval flow

**Files:**
- Create: `portal/app/api/runs/route.ts`, `portal/app/api/runs/[id]/route.ts`, `portal/app/api/runs/[id]/stop/route.ts`, `portal/app/api/runs/[id]/resume/route.ts`, `portal/app/api/runs/[id]/approve/route.ts`, `portal/app/api/runs/[id]/events/route.ts`, `portal/app/api/runs/[id]/log/route.ts`
- Test: `portal/app/api/runs.test.ts`

**Interfaces:**
- Consumes Task 7 `startRun`, `stopRun`, `resumeRun`, `approveRun`.
- Produces the run routes in `spec/api.md`.

- [ ] **Step 1: Write failing route tests** for preflight/disclosure/authorization gates, approval only from `awaiting_approval`, and one-active-run 409.
- [ ] **Step 2: Implement the routes.**
- [ ] **Step 3: Implement approval** that sets `approvedAt` and starts a `submit` run with stored tokens.
- [ ] **Step 4: Run tests, typecheck, and build.**
- [ ] **Step 5: Commit** `feat: add run APIs and approval flow`.

### Task 9: Jobs, applications, companies, and WhatsApp pages

**Files:**
- Create: `portal/app/(dashboard)/jobs/page.tsx`, `portal/app/(dashboard)/jobs/[id]/page.tsx`
- Create: `portal/app/(dashboard)/applications/page.tsx`, `portal/app/(dashboard)/applications/[id]/page.tsx`
- Create: `portal/app/(dashboard)/companies/page.tsx`, `portal/app/(dashboard)/companies/[id]/page.tsx`
- Create: `portal/app/(dashboard)/whatsapp/page.tsx`
- Create: `portal/components/jobs/*`, `portal/components/applications/*`, `portal/components/companies/*`, `portal/components/whatsapp/*`
- Test: `portal/components/jobs.test.tsx`, `portal/components/applications.test.tsx`

**Interfaces:**
- Consumes Task 5 APIs.
- Produces the pages and interaction rules in `spec/ui.md`.

- [ ] **Step 1: Write failing component tests** for job filters, application unverified banner, and WhatsApp promote.
- [ ] **Step 2: Build the jobs list and detail** with fit card and actions.
- [ ] **Step 3: Build applications** with metrics, rows, detail, and tracker sync.
- [ ] **Step 4: Build companies** with ATS badges and manual/supported states.
- [ ] **Step 5: Build WhatsApp** with the read-only instruction and promote flow.
- [ ] **Step 6: Run tests, typecheck, and build.**
- [ ] **Step 7: Commit** `feat: add jobs and applications pages`.

### Task 10: Runs, profile, settings, MCP, and system pages

**Files:**
- Create: `portal/app/(dashboard)/runs/page.tsx`, `portal/app/(dashboard)/runs/[id]/page.tsx`
- Create: `portal/app/(dashboard)/settings/page.tsx`, `portal/app/(dashboard)/mcp/page.tsx`
- Create: `portal/components/runs/*`, `portal/components/settings/*`, `portal/components/mcp/*`
- Modify: `portal/app/(dashboard)/profile/page.tsx`
- Test: `portal/components/runs.test.tsx`, `portal/components/settings.test.tsx`

**Interfaces:**
- Consumes Task 2, 3, 7, and 8 APIs.
- Produces the start dialog, live timeline, approval banner, profile editor, settings forms, and MCP snippets.

- [ ] **Step 1: Write failing component tests** for auto-mode authorization and the LinkedIn-only note.
- [ ] **Step 2: Build the start dialog** with mode cards, keyword selection, caps, disclosure, and confirmation.
- [ ] **Step 3: Build the run detail** with SSE timeline, stop/resume, approval, and log link.
- [ ] **Step 4: Build settings** with limits, search preferences, site policies, agent, disclosure, and export.
- [ ] **Step 5: Build the MCP page** and finish the profile page interactions.
- [ ] **Step 6: Run tests, typecheck, and build.**
- [ ] **Step 7: Commit** `feat: add run and settings pages`.

### Task 11: Skill, docs, and MCP integration

**Files:**
- Modify: `.opencode/skills/job-application-automation/SKILL.md`
- Modify: `README.md`, `AGENTS.md`, `docs/engine-spec.md`, `linkedin/README.md`
- Create: `portal/README.md`
- Modify: `package.json`
- Test: `tests/skill-instructions.test.cjs`

- [ ] **Step 1: Add dashboard/MCP rules** to the skill: modes, run authorization, hard stops, generic per-job approval, WhatsApp read-only.
- [ ] **Step 2: Document setup** for portal, MCP, modes, and live verification.
- [ ] **Step 3: Add root scripts** `portal`, `portal:build`, `portal:start`, `mcp:jobs`.
- [ ] **Step 4: Run the existing skill tests.**
- [ ] **Step 5: Commit** `docs: document job automation control plane`.

### Task 12: Verification and hardening

**Files:**
- Test: `portal/**/*.test.ts`, `portal/mcp/server.test.mjs`
- Modify: any file needed for fixes.

- [ ] **Step 1: Run `npm --prefix portal run typecheck`.**
- [ ] **Step 2: Run `npm --prefix portal test`.**
- [ ] **Step 3: Run `npm --prefix portal run build`.**
- [ ] **Step 4: Run root `npm test`, Python tests, and browser tests.**
- [ ] **Step 5: Run the live sequence from `spec/testing.md`: doctor, scrape, review, approve/submit with the owner, auto with the owner, company inspect, WhatsApp read, MCP call, restart recovery.**
- [ ] **Step 6: Fix every failure and rerun the gates.**
- [ ] **Step 7: Commit** `test: verify job automation control plane`.

---

## Self-review

- **Spec coverage:** Every section of `DESIGN.md` maps to Tasks 1–12. The dashboard, profile, jobs, runs, applications, companies, WhatsApp, settings, MCP, system, safety, and testing are covered.
- **No hidden work:** Existing engine scripts stay; the portal wraps them. No second browser controller. No generic auto-submit.
- **Type consistency:** `startRun`, `prepareTask`, `record_job`, `record_application`, `pause_run`, and `complete_run` are defined once and reused.
- **Review focus:** Red validation, submit timeout, lookalike URL, answer-value leakage, and start race each have a named test.
- **Deferred:** Scheduling, WhatsApp sends, Workday/Greenhouse/Lever adapters, cover letters, and multi-user auth are out of scope.

---

## Status

Tasks 1–11 are implemented in `portal/`. Automated gates pass:

```sh
npm --prefix portal run typecheck
npm --prefix portal test
npm --prefix portal run build
```

Task 12 live verification with the owner is still pending: a real scrape, review, approved submit, authorized `auto` run, company inspect, WhatsApp read, MCP call, and restart recovery against the signed-in Chrome profile. Run it with the owner present; do not substitute synthetic data for the live check.

## Next plan

Run kinds with cursor memory, then the LinkedIn Job Finder: `docs/superpowers/plans/2026-12-12-runs-memory-and-linkedin-job-finder.md`. Build the tasks in the stated order.
