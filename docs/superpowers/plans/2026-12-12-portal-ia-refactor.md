# Portal IA and job tracker refactor

Date: 2026-12-12
Source request: `PROMPT.md`

## Goal

One tracker-shaped portal: jobs are the home and the single record. Automation is one page with WhatsApp, LinkedIn, and runs. Settings holds engine, email, phone access, MCP, and system. Mobile uses a bottom dock with a center menu sheet, not a sidebar.

## Task 1: Job record and tracker state

Files: `portal/lib/server/jobs.ts`, `portal/tests/jobs.test.ts`

- Add `archivedAt: string | null`, `followUpAt: string | null`, `outcome: "none" | "rejected" | "interview" | "offer"` to `Job` and `shape()`.
- `listJobs` hides archived jobs unless `filters.archived === "true"`; `"all"` includes both.
- Add `trackJob(id, action)` for `applied`, `rejected`, `interview`, `offer`, `follow_up`, `clear_follow_up`, `archive`, `unarchive`. Rejected sets `archivedAt` and `outcome`.
- Add `companySummaries()` aggregating jobs by company name with open/applied/archived counts.
- Add `extractRequirements(description)` returning bullet or requirement-like lines.
- Extend `jobSummary` with tracker fields.
- Tests: archive hides from default list; rejected sets archive + outcome; company aggregation; requirements extraction.

## Task 2: Email defaults and placeholders

Files: `portal/lib/server/email.ts`, `portal/lib/server/email-templates.ts`, `portal/tests/email.test.ts`

- `saveEmailConfig` accepts `smtpEnabled`. Gmail browser send is the default and needs no SMTP host or password. SMTP requires both only when enabled.
- `publicEmailConfig` exposes `smtpEnabled` and keeps the password secret.
- `renderTemplate` leaves `{{key}}` visible when the value is empty.
- `draftEmail` writes `{{name}}`, `{{email}}`, `{{role}}`, `{{company}}` when a confirmed value is missing.
- Tests: Gmail-only config saves; empty variable stays as a placeholder; missing profile values stay visible.

## Task 3: Shell, routing, and mobile navigation

Files: `portal/components/workspace-frame.tsx`, `portal/components/shell.tsx`, `portal/app/globals.css`, `portal/app/(dashboard)/page.tsx`, `portal/app/(dashboard)/applications/*`, `portal/app/(dashboard)/email/page.tsx`, `portal/app/(dashboard)/mcp/page.tsx`, `portal/app/(dashboard)/system/page.tsx`

- Sidebar links: Jobs, Automation, Companies, Profile, Settings. Count sits in a fixed right slot with a gap.
- Mobile: no sidebar. Fixed bottom dock with Jobs, Automation, center menu button, Companies, Profile. Center opens a full-height bottom sheet with every destination and closes on navigation or Escape.
- `/` redirects to `/jobs`.
- `/applications` redirects to `/jobs?view=applied`; `/applications/[id]` finds the linked job and redirects to it.
- `/email` redirects to `/settings#email`; `/mcp` to `/settings#mcp`; `/system` to `/settings#system`; `/runs` and `/runs/[id]` stay as redirects to `/automation/...`.
- Metadata titles cover the new routes.

## Task 4: Jobs tracker page

Files: `portal/app/(dashboard)/jobs/page.tsx`, new `portal/components/job-row-actions.tsx`

- Home shows all jobs with search, status, source, company, fit, archive filter, and applied/rejected markers.
- Each row has icon actions: edit, archive/unarchive, delete. Delete asks for confirmation.
- Empty state points at Automation.
- Counts and `Applied` state stay visible at a glance.

## Task 5: Job detail

Files: `portal/app/(dashboard)/jobs/[id]/page.tsx`, new `portal/components/job-email.tsx`, new `portal/components/job-apply.tsx`, `portal/components/job-actions.tsx`

- Header: status, source, applied check, edit icon, archive icon, delete icon.
- Source card shows source, source id, listing URL.
- Requirements list from `extractRequirements`; fit stays.
- Raw parsed JSON in a collapsed `<details>`.
- Apply button opens a dialog with Manual, Assisted, and AI modes. Manual opens the listing. Assisted starts the existing review run for supported LinkedIn Easy Apply jobs. AI starts the authorized auto run only when MCP is configured; otherwise it is disabled with the reason.
- Inline email panel: show the draft for this job, view or edit, save, delete, and Send. Send saves edits, approves, and enqueues the existing Gmail queue after a confirmation dialog that shows from, to, subject, full body, and attachment. Missing recipient asks for one. No separate email page.
- Application evidence for a job renders here.

## Task 6: Companies and automation

Files: `portal/app/(dashboard)/companies/page.tsx`, new `portal/app/(dashboard)/automation/page.tsx`, `portal/app/(dashboard)/automation/linkedin/page.tsx`, `portal/app/(dashboard)/automation/whatsapp/page.tsx`, `portal/app/(dashboard)/automation/runs/page.tsx`, `portal/app/(dashboard)/automation/runs/[id]/page.tsx`

- Companies page is derived from jobs; clicking a company opens `/jobs?company=<name>`.
- Automation page: cards for LinkedIn, WhatsApp, and Runs, plus the run list and run start control.
- LinkedIn page: policy summary, run start, and a link to LinkedIn jobs.
- WhatsApp and runs reuse the existing reviewed workflows under the automation path.

## Task 7: Settings

Files: `portal/app/(dashboard)/settings/page.tsx`, `portal/components/settings-form.tsx`, new `portal/components/email-settings.tsx`, new `portal/components/mcp-settings.tsx`, new `portal/components/system-settings.tsx`

- Sections: Engine, Email, MCP, Phone access, System, Site policies.
- Default mode saves immediately on click. Limits and search keep an explicit save.
- Email: Gmail browser send is the primary path, SMTP optional behind a toggle. From name/email, resume, template editor with variable descriptions, queue, and outbox summary.
- MCP: live status for the Playwright extension and the job-automation MCP server, config snippets, and tool list.
- System: doctor checks, versions, paths, recent run logs.
- Phone access keeps the existing remote panel.

## Task 8: Profile

Files: `portal/components/profile-editor.tsx`, `portal/app/(dashboard)/profile/page.tsx`

- Always-editable sections keep Add role, Add education, remove, and Save.
- Add a raw JSON view with copy, a config schema copy block, and an add-answer affordance that links to the answer bank.

## Task 9: Verification

- `npm run portal:typecheck`
- `npm run portal:test`
- `npm run portal:build`
- Restart the portal; check `/jobs`, `/automation`, `/automation/linkedin`, `/jobs/<id>`, `/settings`, `/profile` on loopback and over the tunnel.
