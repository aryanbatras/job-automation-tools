# UI Specification

## Visual system

Copied from PromptXP, MIT:

- IBM Plex Sans variable and IBM Plex Mono, self-hosted.
- White page, tinted `card` surfaces, one saturated violet accent, one warm yellow highlight.
- No borders, no shadows, no gradients. Hierarchy comes from type, space, and surface tint.
- Dark theme uses the same tokens with a near-black page.
- Radius: `0.5rem`, `0.75rem`, `1rem`, `1.5rem`.
- Type scale: micro 12, caption 13, label 14, body 16, lead 18, title 22, heading 30, display 40, hero 64.
- Numeric values use `font-mono` and tabular figures.
- Status colors: good green, warn amber, bad red, signal yellow.

## Shell

- Left sidebar, 260px expanded, icon rail collapsed, overlay under 768px.
- Wordmark: **Job Automate** with a small `control plane` caption.
- Primary navigation:
  - Overview
  - Jobs
  - Runs
  - Applications
  - Companies
  - WhatsApp
  - Profile
  - Settings
  - MCP
  - System
- Counts on Jobs, Runs, Applications.
- Active item: accent tint + purple text.
- Theme toggle at the bottom.
- Sticky page header: display title, short description, right-side counts, primary action.
- Main content max width 1400, 24px bottom padding.
- Mobile: sidebar becomes a dialog; header wraps; actions stay visible.

## Shared components

- `PageHeader`: title, description, counts, actions.
- `Stat`: label, value, delta, tone.
- `StatusDot`: dot + text, never color alone.
- `Card`: tinted surface, 1rem radius, padding 16–24.
- `Row`: job/application row with title, meta, badges, score, action.
- `EmptyState`: short explanation and one action.
- `RunTimeline`: vertical event list with time, type, message.
- `ModeCard`: selectable mode with description and safety note.
- `ConfirmDialog`: irreversible action confirmation with exact scope.
- `CopyBlock`: command or config snippet with copy button.
- `FieldStatus`: answered, prefer not to disclose, not applicable, unanswered.
- `FitBadge`: score + verdict, with reasons on detail.

## Overview

Sections:
1. **Header** — "Overview", "Everything the job engine knows, in one place." Primary: Start run.
2. **Status strip** — Preflight, Playwright MCP, Active run, Applied under 24h.
3. **Needs attention** — paused run, unverified submission, unknown answer, blocked preflight. Each links to the exact page.
4. **Today** — submitted, awaiting approval, failed, skipped.
5. **Queue** — counts by status and source.
6. **Fit distribution** — apply/review/skip bars.
7. **Recent applications** — last 8, with result and company.
8. **Current mode** — Scrape / AI review / Auto apply, with a one-line explanation and a Settings link.

Empty state: "No jobs yet. Start with a scrape run."

## Jobs

- Filter bar: search, status, source, company, fit.
- Rows show title, company, location, source, fit score, status, updated.
- Detail page:
  - header with title, company, location, source, status;
  - actions: Queue, Start review, Start auto (LinkedIn only), Skip, Open listing;
  - fit card: score, verdict, reasons, gaps, red flags;
  - description in a readable measure;
  - linked application and run.
- Add job dialog: URL, title, company, location, source auto-detect, company link.
- Manual jobs show a `manual` badge.

## Runs

- List: mode, status, counts, started, duration, current job.
- Start dialog:
  - mode cards;
  - keyword multi-select from preferences;
  - max jobs and pages;
  - auto authorization checkbox and confirmation for auto mode;
  - provider disclosure if not accepted;
  - preflight blocker.
- Detail:
  - status header and progress counts;
  - current job card;
  - stop/resume;
  - timeline;
  - results table;
  - raw log link.
- Paused banner explains the exact stop and offers Open job / Open Chrome / Resume.
- `awaiting_approval` banner links to the application and Approve & submit.

## Applications

- Metrics: submitted, unverified, failed, success rate, applied under 24h.
- Filter bar: result, source, search.
- Rows: when, job, company, result, reason, gaps.
- Detail: evidence, fields without values, questions without values, linked run, tracker entry, verify action.
- `submission_unverified` row is visually prominent and blocks new applications.
- Sync tracker action.

## Companies

- Add company dialog.
- Rows: name, domain, ATS, supported/manual, jobs count, last activity.
- Detail: careers link, policy, linked jobs, notes.
- Supported ATS: Wellfound, Ashby, Google Forms, enabled generic. Manual: Greenhouse, Lever, Workday, unknown.
- No careers scraping in the first release.

## WhatsApp

- Instruction card: open the channel in WhatsApp Web, keep it open, then read.
- Read button starts a WhatsApp run.
- Message rows: time, sender, text, links, promote button.
- Privacy note: read-only, no sends, job-related messages only.
- Empty state explains the channel must be open.

## Profile

- Preflight banner with missing paths and a link to the exact section.
- Completeness meter: answered/total.
- Sections: Identity, Contact, Links, Employment, Education, Skills, Preferences, Sensitive answers.
- Each field has a status and an edit dialog. Sensitive fields require `answered`, `prefer_not_to_disclose`, or `not_applicable`.
- Save requires a section confirmation checkbox.
- Resume card: upload, extract, view draft, run suggestions.
- Suggestions list: path, value, reason, confidence, Accept/Reject.
- Answer bank table: question, answer, source, sensitivity, domain, confirmed.
- Pending answers and field gaps lists.

## Settings

- Default mode cards.
- Limits: max per run, max per day, max failures, stop on unknown (locked true for auto).
- Search preferences: keywords, location, remote, easy apply, date posted, max pages, max applications, experience levels, include/exclude patterns.
- Site policies: LinkedIn stop-only, generic domains.
- Agent: model override, steps.
- Provider disclosure.
- Data: paths, export, open logs.
- Appearance: System/Light/Dark.

## MCP

- Project config snippet.
- `opencode mcp add` command.
- Tool list grouped by read/write.
- Link to `/api/schema`.
- Note: auto apply cannot start from MCP.

## System

- Doctor checks with pass/warn/fail.
- Versions and paths.
- Playwright MCP status and one-browser-controller warning.
- OpenCode service status.
- Recent run logs.
- Data export.

## Interaction rules

- No destructive action without a confirmation dialog naming the exact job/application/run.
- Auto apply confirmation names the cap, LinkedIn-only scope, and hard stops.
- Stop run does not close Chrome.
- A red validation error keeps the same job open and shows the exact field label.
- No toast for a background state change that needs action; use a persistent banner.
- Keyboard: `/` focuses search, `Esc` closes dialogs, `j/k` moves job rows.
- Reduced motion respected.
- All status text is readable without color.
- All form controls have labels.
- Empty states never show fake data.

## Copy rules

- Direct, short, no hype.
- Say "applied under 24 hours", not "today's applications".
- Say "needs your answer", not "AI is thinking".
- Say "submission unverified", not "maybe submitted".
- Say "read-only" on WhatsApp.
- Say "LinkedIn only" on auto apply.
