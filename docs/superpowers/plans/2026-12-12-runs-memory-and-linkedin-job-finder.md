# Plan: Run Kinds, Cursor Memory, and LinkedIn Job Finder

**Date:** 2026-12-12
**Source prompt:** `prompt.md` (features 1-6)
**Order:** Phase 1 (run kinds + memory) first, then Phase 2 (LinkedIn Job Finder). This one document covers both.

**Goal:** Stop the loop. A run must continue from where it stopped, never scan page 1 again, and must split into clear types: scraper run, automation run, email sender run. Then add the LinkedIn Job Finder sub-system that reads 50-100 posts, extracts emails and roles, and offers one copy-all list with one template.

**Shape:** Extend the existing JSON stores and the existing `task.js` browser tasks. No new database, no second browser controller. All browser work stays in reviewed files run by Playwright MCP.

---

## What causes the loop today

- `linkedin/automation/scripts/task.js` `search` takes only `--keyword` and `--page`. Every run starts at page 1.
- `portal/lib/server/runs.ts` keeps `cursor: { keywordIndex, pageIndex, jobId }` inside one run journal. It dies when the run ends.
- Dedupe exists only as agent behaviour: it calls `list_jobs` and `list_applications` and decides again.
- There is no seen list, no page watermark, and no "this keyword is exhausted" flag.
- One run mode (`auto`) carries all the work, so a scraper and an applier look the same in the UI and in the logs.
- A red field error reaches `task-form.js` as `invalid`, but the run has no saved evidence and no one-click resume from that exact step.

---

## Contract for both phases

- JSON stays the store. New memory files live under `portal/data/` (ignored).
- A run never re-reads a page that the cursor already passed.
- A run never opens a job that the seen list already holds with a decision.
- A red validation error stops the run, saves the field, the message, and a screenshot, and resumes at the same job and step.
- The LinkedIn Applied page is the only trusted application count for display and caps.
- Scraper runs never open an application form. Automation runs do. Email sender runs never touch job forms.
- All existing gates stay: preflight, disclosure, one active run, daily cap, submit once then verify, CAPTCHA stop-only.

---

## Phase 1 status (2026-12-12)

- Tasks 1-4 are built: run kinds, cursor store and routes, resume prompts, seen jobs, LinkedIn count snapshots.
- Task 5 is built except the automatic screenshot: a red stop saves the job, step, field, and message in `portal/data/failures.json` and exposes `GET /api/runs/<id>/introspect`. A screenshot needs the agent to call the Playwright screenshot tool; it is not captured inside the task file.
- Task 6 gates pass: typecheck 0, portal tests 76/76, build 0. A live page-1 scrape of `react developer` wrote `portal/data/cursors.json` with 25 seen ids and `nextPage: 2`.
- Not yet done: `posts` and `email-send` modes stay in Phase 2. The run kind is classified from the existing modes only.

## Phase 2 status (2026-12-12)

- Tasks 7-12 are built: `posts` reader and CLI, deterministic extraction, the `posts` run, the Job Finder page with copy-all, the `email-send` run with drafts, and the docs.
- Checks pass: portal typecheck 0, portal tests 89/89, portal build 0, root tests 69/69.
- Live check: the `posts` task read 4 real posts for `react developer` on the signed-in Chrome. The portal wrote `linkedin/content/local/posts/2026-12-12-react-developer.md`, kept 1 email, dropped 3 with reasons, and the Job Finder page showed the list.
- One live `email-send` run created a draft for the kept email and stopped at `awaiting_approval`. No email was sent.
- Not yet done: a full 50-100 post read on one keyword. The content search rendered a small first batch in this signed-in session, so the reader returned 4 posts and marked the cursor exhausted. More posts need a deeper scroll pass.
- The post reader uses the current content-search card DOM (`[componentkey]` cards with a profile link). Post ids are a stable text hash, and the author profile is the post link, because the search does not expose a permalink before a post is opened.

# Phase 1 - Run kinds and memory

### Task 1: Run kinds

**Files:**
- Modify: `portal/lib/server/runs.ts`, `portal/lib/server/runner.ts`, `portal/lib/server/settings.ts`, `portal/lib/server/run-prompts.ts`
- Modify: `portal/app/api/runs/route.ts`, `portal/app/(dashboard)/runs/page.tsx`
- Test: `portal/lib/server/runs.test.ts`, `portal/lib/server/runner.test.ts`

**Interfaces:**
- Produces `RunKind = "scraper" | "automation" | "email"`.
- Produces `MODE_KIND: Record<RunMode, RunKind>` and `KIND_MODES`.
- Adds `kind: RunKind` to `RunJournal` and to `runSummary`.
- Adds modes `posts` (Job Finder scan) and `email-send`.

- [ ] **Step 1:** Add `kind` to the journal with a read-time default from the mode, so old runs still open.
- [ ] **Step 2:** Map modes: `scrape` and `posts` -> `scraper`; `review`, `auto`, `submit`, `verify`, `generic` -> `automation`; `whatsapp` and `profile` -> `scraper`; `email-send` -> `email`; `tracker` -> `automation`.
- [ ] **Step 3:** Gate by kind in `checkGates`: scraper runs refuse `applicationId`; email runs refuse `jobId` and refuse any browser-job task; automation keeps the current gates.
- [ ] **Step 4:** Show the kind in the start dialog and on the run page, next to the mode.
- [ ] **Step 5:** Tests: kind defaults, scraper cannot submit, email run cannot open a job.
- [ ] **Step 6:** `npm --prefix portal run typecheck && npm --prefix portal test`.

### Task 2: Cursor store

**Files:**
- Create: `portal/lib/server/cursors.ts`
- Create: `portal/app/api/cursors/route.ts`, `portal/app/api/cursors/[key]/route.ts`
- Modify: `portal/mcp/server.mjs`, `portal/mcp/tools.mjs`
- Test: `portal/lib/server/cursors.test.ts`

**Interfaces:**
- Produces `cursorKey({ source, keyword, filters })` -> stable short hash.
- Produces `readCursor(key)`, `advanceCursor(key, patch)`, `resetCursor(key)`, `listCursors()`.
- File: `portal/data/cursors.json`:

```json
{
  "linkedin-search:remote-react:9f3c1a": {
    "source": "linkedin-search",
    "keyword": "react developer",
    "filters": ["remote", "entry"],
    "nextPage": 3,
    "seenIds": ["4499538007"],
    "lastSeenAt": "2026-12-12T13:40:00.000Z",
    "exhaustedAt": null,
    "lastRunId": "run-12-december-2026-7"
  }
}
```

- MCP tools: `get_cursor`, `list_cursors`, `advance_cursor`, `reset_cursor`.

- [ ] **Step 1:** Write failing tests: new key defaults, advance keeps seen ids unique and capped at 1000, exhausted stops page growth, reset clears page but keeps history note.
- [ ] **Step 2:** Implement with `readJson`/`writeJsonAtomic` from `store.ts`.
- [ ] **Step 3:** Add the routes with fixed-key validation only (`StoreError(400, "invalid_cursor_key")`).
- [ ] **Step 4:** Add the four MCP tools and list them on the MCP page.
- [ ] **Step 5:** Tests and typecheck.

### Task 3: Search that resumes

**Files:**
- Modify: `portal/lib/server/run-prompts.ts` (`SEARCH`), `portal/lib/server/runner.ts` (`resumeRun`)
- Modify: `portal/lib/server/jobs.ts`
- Modify: `portal/mcp/tools.mjs`
- Test: `portal/lib/server/run-prompts.test.ts`

**Interfaces:**
- Produces `next_search_step(runId)` MCP tool returning `{ keyword, page, skipIds, exhausted }` from run config plus cursors.
- Adds fields to `Job`: `firstSeenRunId: string | null`, `skipReason: string | null`.
- `list_jobs` gains `unseen: true` filter.

- [ ] **Step 1:** Prompt change: "Before each search page, call `next_search_step`. Use its page. Never call page 1 while its cursor has `nextPage` > 1. Skip every id in `skipIds`."
- [ ] **Step 2:** After a page: `advance_cursor` with next page, the ids seen, and `exhaustedAt` when the page had no new cards twice.
- [ ] **Step 3:** After each decision: `record_job` writes `firstSeenRunId` and `skipReason`; a skipped job never returns as a candidate again.
- [ ] **Step 4:** Resume: a scraper run continues from `next_search_step`, not from keyword 0 page 0. Add the same rule for `whatsapp` (it already keeps a saved date window).
- [ ] **Step 5:** Test: resume prompt names the saved page and skip ids; an exhausted keyword moves to the next keyword.
- [ ] **Step 6:** Run the portal tests.

### Task 4: LinkedIn as the count of truth

**Files:**
- Modify: `portal/lib/server/applications.ts`, `portal/lib/server/tracker.ts`, `portal/lib/server/run-prompts.ts`
- Create: `portal/app/api/applications/linkedin-count/route.ts`
- Modify: `portal/components/applications/*`, `portal/app/(dashboard)/applications/page.tsx`
- Test: `portal/lib/server/applications.test.ts`

**Interfaces:**
- Produces `linkedinCount()` -> `{ count: number, scannedAt: string, runId: string } | null` from the last `tracker` task result.
- Produces `countDrift()` -> local submitted minus LinkedIn count, with job ids.

- [ ] **Step 1:** Store each tracker scan as a snapshot (date, count, job ids seen).
- [ ] **Step 2:** Show LinkedIn count as the headline number; show the local number as "recorded here" and any drift as a warning chip.
- [ ] **Step 3:** Cap checks use the local count (it is conservative), but the UI never calls the local number the truth.
- [ ] **Step 4:** Add a `tracker` run shortcut on the Applications page: "Check LinkedIn count".
- [ ] **Step 5:** Tests for snapshot parsing, drift sign, and stale snapshot age.

### Task 5: Red-error stop, introspect, resume

**Files:**
- Modify: `linkedin/automation/browser/task-form.js`, `linkedin/automation/browser/task-actions.js`, `linkedin/automation/browser/task-job.js`
- Modify: `portal/lib/server/task-bridge.ts`, `portal/lib/server/runs.ts`
- Create: `portal/lib/server/failures.ts`, `portal/app/api/runs/[id]/introspect/route.ts`
- Test: `portal/lib/server/failures.test.ts`, `tests/mcp-workflows.test.cjs`

**Interfaces:**
- Task result `invalid` gains `{ fieldLabel, errorText, step, screenshot }`; the screenshot is written under `portal/data/artifacts/<runId>/`.
- Produces `recordFailure(runId, detail)` and `failureNotebook()` -> last 50 stops with fix note and commit.
- Produces `introspectRun(id)` -> `{ jobId, step, fieldLabel, errorText, screenshotPath, lastTasks }`.

- [ ] **Step 1:** Capture a screenshot on `invalid` in `task-form.js` (viewport, `type: "jpeg"`, quality 60). Keep the field label and the visible message only; never the value.
- [ ] **Step 2:** `pause_run` with reason `red_validation` writes the failure record and stores `current.step`.
- [ ] **Step 3:** On the run page show a red block: job, step, field, message, screenshot, and three buttons: "Open introspect", "Fix answer", "Resume from step".
- [ ] **Step 4:** Resume sends the same run id and cursor. The agent re-runs only that step, not `easy-apply` again.
- [ ] **Step 5:** `failures.json` records the cause and the fix (file and one line). This is the self-fixing note for later runs.
- [ ] **Step 6:** Tests: no screenshot on success; introspect returns the saved step; resume prompt says "same job, same step".

### Task 6: Phase 1 gate

- [ ] **Step 1:** `npm --prefix portal run typecheck`, `npm --prefix portal test`, `npm --prefix portal run build`.
- [ ] **Step 2:** One live scrape run with the owner: check that a second run starts at the saved page, and that a job skipped in run one is not offered again.
- [ ] **Step 3:** Record the observed page numbers in the run timeline as proof.

---

# Phase 2 - LinkedIn Job Finder

### Task 7: Read 50-100 posts into one MD file

**Files:**
- Create: `linkedin/automation/browser/task-posts.js`
- Modify: `linkedin/automation/scripts/task.js` (add `posts` action), `linkedin/automation/browser/task-runtime.js`
- Modify: `linkedin/README.md`
- Test: `tests/mcp-workflows.test.cjs`

**Interfaces:**
- CLI: `npm run --silent linkedin -- posts --keyword "react developer" --limit 80 --since-days 7`
- Task returns `{ status, keyword, posts: [{ id, url, author, ageText, ageDays, text }], truncated }`.
- Writes `linkedin/content/local/posts/<yyyy-mm-dd>-<slug>.md` with one section per post and a header block (keyword, date, count).

- [ ] **Step 1:** Open `/search/results/content/?keywords=<kw>&sortBy=date_posted`, with the stored preferences as the base URL.
- [ ] **Step 2:** Scroll in steps until `limit` posts or 15 scrolls with no new cards. Cap text at 4000 chars per post.
- [ ] **Step 3:** Stop on login, CAPTCHA, or a redirect that is not a posts search. Never follow a post link.
- [ ] **Step 4:** Dedupe posts by id within the run. Write the MD file once, atomically.
- [ ] **Step 5:** Test with a synthetic posts page: 3 cards, one duplicate, one "1w" age.

### Task 8: Deterministic extraction

**Files:**
- Create: `linkedin/automation/scripts/extract-post-emails.js`
- Create: `portal/lib/server/job-finder.ts`
- Modify: `portal/lib/server/email.ts` (reuse `scrapeEmails`)
- Test: `tests/post-extraction.test.cjs`

**Interfaces:**
- Produces `extractEmails(text)`, `extractRoles(text)`, `classifyPost(post, filters)`.
- Produces `readFinderResults()`, `writeFinderResults(rows)`.
- Row: `{ email, roles: string[], postUrl, author, ageDays, verdict: "keep" | "drop", reasons: string[] }`.
- File: `portal/data/job-finder.json`.

- [ ] **Step 1:** Email regex: plain and `name [at] domain [dot] com`. Lowercase, trim, reject image and example domains, dedupe.
- [ ] **Step 2:** Role detection from a keyword table in preferences (`react`, `frontend`, `full stack`, `node`, `remote`), not from guessed seniority.
- [ ] **Step 3:** Filters: drop posts older than `sinceDays`, drop exclusion words (`senior`, `5+ years`, `onsite`, `unpaid`, `commission only`), drop posts with no email.
- [ ] **Step 4:** Keep the reason for every drop so the user can see why.
- [ ] **Step 5:** Tests: mixed-case email, "at/dot" form, expired post, excluded post, duplicate email across posts merged with both roles.

### Task 9: Keyword choice by AI, run type `posts`

**Files:**
- Create: `portal/prompts/job-finder.md`
- Modify: `portal/lib/server/run-prompts.ts`, `portal/lib/server/runner.ts`, `portal/lib/server/runs.ts`
- Modify: `portal/app/api/tasks/prepare/route.ts`
- Test: `portal/lib/server/run-prompts.test.ts`

**Interfaces:**
- `posts` run config uses `keywords`, `maxPosts` (50-100), `sinceDays`.
- Prompt: choose 3-6 keywords from the confirmed preferences and the last 30 days of results; say why in one line each; then read each keyword's posts and write one MD file per keyword.

- [ ] **Step 1:** Add the `posts` loop to `LOOPS`: read posts, extract, write results, record counts, complete.
- [ ] **Step 2:** Prompt rule: do not repeat a keyword whose cursor is not exhausted within 24 hours.
- [ ] **Step 3:** `prepare_task` accepts `posts` with keyword, limit, and since-days, and rejects a limit over 100.
- [ ] **Step 4:** Test: prompt names the limit and the last run date; over-limit is rejected.

### Task 10: Job Finder page and copy-all

**Files:**
- Create: `portal/app/(dashboard)/job-finder/page.tsx`, `portal/components/job-finder/*`
- Create: `portal/app/api/job-finder/route.ts`, `portal/app/api/job-finder/[email]/route.ts`
- Modify: `portal/components/shell.tsx` (nav entry)
- Test: `portal/components/job-finder.test.tsx`

**Interfaces:**
- `GET /api/job-finder` -> `{ rows, emails, commaSeparated, lastRunAt }`.
- `POST /api/job-finder/queue` -> creates email recipients for the kept rows.
- `commaSeparated` is the exact string the copy button copies.

- [ ] **Step 1:** Table: email, roles, post author, age, verdict reason. Kept rows first.
- [ ] **Step 2:** Header shows `n emails` and one input with the comma-separated list plus "Copy all emails" through `copyText`.
- [ ] **Step 3:** One general template card with the existing template variables, a preview with the first kept row, and "Queue for email sender run".
- [ ] **Step 4:** Drop rows stay visible in a collapsed "Dropped" section with reasons.
- [ ] **Step 5:** Component tests: copy string format, queue disabled with no kept rows, dropped section count.

### Task 11: Email sender run

**Files:**
- Modify: `portal/lib/server/runner.ts`, `portal/lib/server/run-prompts.ts`, `portal/lib/server/runs.ts`
- Modify: `portal/app/api/email/queue/route.ts`, `portal/app/(dashboard)/runs/page.tsx`
- Test: `portal/lib/server/runner.test.ts`

**Interfaces:**
- Mode `email-send`, kind `email`. Config: `templateId`, `recipientIds` or the queued set, `maxRecipients`.
- Produces one draft per recipient, then waits for approval before any send.

- [ ] **Step 1:** Gate: no `jobId`, no browser task, template must exist, at least one recipient.
- [ ] **Step 2:** Draft with the one template and the resume attachment; no per-email AI rewrite.
- [ ] **Step 3:** The run pauses at `awaiting_approval`; the existing draft approve and send buttons stay the only way to send.
- [ ] **Step 4:** The run counts drafts, approved, sent, failed, and stops on the first send error without retrying.
- [ ] **Step 5:** Tests: gate rejects a job id, template missing, no recipients; approval is required.

### Task 12: Docs, skill, and the gate

**Files:**
- Modify: `.opencode/skills/job-application-automation/SKILL.md`, `AGENTS.md`, `README.md`, `docs/engine-spec.md`, `PLAN.md`
- Test: `tests/skill-instructions.test.cjs`

- [ ] **Step 1:** Document run kinds, cursor keys, the seen rule, the red-error loop, and the Job Finder limits.
- [ ] **Step 2:** Add one line to `AGENTS.md`: a scraper run never opens a form; an automation run always verifies; an email run never sends without approval.
- [ ] **Step 3:** Run `npm --prefix portal run typecheck`, `npm --prefix portal test`, `npm --prefix portal run build`, and the root `npm test`.
- [ ] **Step 4:** One live Job Finder run with the owner: one keyword, 50 posts, one MD file, emails on the page, copy-all works.
- [ ] **Step 5:** Update `PLAN.md` status with what shipped and what is still unverified.

---

## Order and dependencies

1. Task 1 (kinds) before Task 2 (cursors): the cursor belongs to a kind.
2. Task 2 before Task 3: the search prompt reads the cursor.
3. Task 5 and Task 3 are independent after Task 2; build in the listed order.
4. Task 7 and Task 8 before Task 10: the page reads extraction output.
5. Task 11 needs Task 10's queue.
6. Task 6 and Task 12 are hard gates: no claim of "working" without them.

## Self-review

- **Prompt coverage:** Feature 1 -> Tasks 7-10. Feature 2 -> deferred, LinkedIn, WhatsApp and email only. Feature 3 -> Task 4. Feature 4 -> Tasks 1-3 and 5. Feature 5 -> Task 10. Feature 6 -> Tasks 1 and 11. Red-error rule -> Task 5. Memory rule -> Tasks 2, 3, 5.
- **No new browser:** all browser steps are reviewed task files run through Playwright MCP.
- **No lost data:** every new file is under `portal/data/` or `linkedin/content/local/posts/`; no existing record is rewritten in place.
- **Deferred:** Workday, Greenhouse, Lever adapters; scheduling; automatic sending; CAPTCHA handling.
