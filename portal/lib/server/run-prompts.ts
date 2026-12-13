import { submittedToday } from "./applications";
import { readSettings } from "./settings";
import type { RunJournal } from "./runs";

const CONTRACT = `You are the headless job-runner for the Job Automate control plane.
Read .opencode/skills/job-application-automation/SKILL.md and docs/engine-spec.md before acting.
Use only the job-automation MCP tools and reviewed browser task files.
Never edit files, run shell commands, fetch the web, or ask questions.
One job in flight. Stop on any unknown answer, sensitive field, red validation error, CAPTCHA, login challenge, or ambiguous control.
Record every candidate, task result, application, and stop through the MCP.
Run only files under linkedin/automation/dist/tasks/, companies/generic/, or whatsapp/ returned by the MCP.`;

const SEARCH = `This is a scraper run. It never opens an application form.
Before each search page, call next_search_step with this run id. Use the keyword and page it returns. Never start a keyword at page 1 when its cursor is past it.
Read only job ids that are neither in the returned skipIds nor already in list_jobs.
For each candidate, open its description, expand any "see more" control so the whole text loads, scroll the description to its end to reveal a contact email, compare it with the confirmed profile, then call record_job with a fit verdict and a short reason.
Keep the whole description text in record_job, including an email when one is shown. A job with an email is high priority: record it first.
After the whole page is handled, call advance_search_cursor with this run id, the keyword, the page, every job id on that page, and exhausted true only after two pages in a row had no new cards.
When the cursor is exhausted for every keyword, complete_run with the candidate count.`;

const REVIEW = `Scrape first, then for each job with fit verdict apply, in order:
prepare_task easy-apply, run the returned file, prepare_task inspect, run it, prepare_task autofill, run it.
Advance one step at a time with prepare_task advance. On any red error, unknown field, sensitive field, or ambiguous control: pause_run with the exact reason and stop.
At the final review step: record_application with result awaiting_approval, pause_run, and stop. Never click Submit.`;

const AUTO = `Scrape and review first, then apply to each suitable LinkedIn Easy Apply job in order.
Prepare and run easy-apply, inspect, autofill, then advance one step at a time.
At the final review step: prepare_task submit, run it exactly once, then prepare_task verify and run it.
Record submitted only with exact-job evidence. If evidence is missing, record submission_unverified, pause_run, and stop.
Never click Submit twice. Never retry. Stop when the authorized cap is reached.`;

const AUTO_ONE = `This run applies to one target job only. Do not search.
The target job id is a portal id such as linkedin-4499538007. Browser tasks need the numeric part only (4499538007); strip the linkedin- prefix when you call prepare_task.
Call get_job for the target id. If its fit verdict is skip, pause_run with reason target_skipped and stop.
Prepare and run goto for the numeric id first. Read its description and keep its review token. If goto returns no review token, pause_run with its status and stop.
Then prepare and run easy-apply with that review token, inspect, and autofill for that one job, in that order.
Advance one step at a time with prepare_task advance. On any red error, unknown field, sensitive field, ambiguous control, blocking dialog, or missing Easy Apply form: pause_run with the exact reason and stop.
At the final review step: prepare_task submit, run it exactly once, then prepare_task verify for the same job id and run it.
Record submitted only with exact-job evidence. If evidence is missing, record submission_unverified, pause_run, and stop.
Never click Submit twice. Never retry. Never open another job.`;

const VERIFY = `This run verifies one prior submission.
Read the application record, prepare the verify task with the numeric LinkedIn job id and the stored review token, and run it once.
Record submitted with the exact evidence text when the Applied list shows this job. If the evidence is missing, pause_run with submission_unverified and stop.
Never resubmit, never click Apply, never open an application form.`;

const SUBMIT = `This is a single approved application. Prepare and run submit exactly once, then verify.
Record submitted or submission_unverified with the evidence text. Never retry a submit.`;

const GENERIC = `This is one company/ATS application through the reviewed generic workflow.
Call get_run_context, then get_job for the run job id, then open the job url with playwright_browser_navigate.
Prepare start, inspect, prepare (final review), and stop before submit.
Fill only confirmed answers with the narrow Playwright tools. On any unknown, sensitive, or ambiguous field: pause_run and stop.
Do not submit until the dashboard records per-application approval.`;

const WHATSAPP = `This is a read-only WhatsApp channel read. It is one pipeline: store job messages, then turn job links into job records.
Call prepare_whatsapp_task with this run id, then run the returned filename once with the Playwright browser code tool. The reader scrolls each selected channel only back to the saved date window.
If the reader returns needs_login, pause_run with that reason and stop. Never solve a login, QR, or CAPTCHA challenge.
If it returns not_ready or channel_list_unavailable, WhatsApp Web was still loading its Channels list. Wait 15 seconds, then run the same file once more. If it is still not ready, pause_run with reason whatsapp_not_ready and say that WhatsApp Web has not shown its Channels list yet.
If it returns channel_not_found, this is not a failure of the system: call record_whatsapp_messages with the messages it returned (usually none), then complete_run and list the channel names the reader discovered, so the person can correct the channel filter.
Call record_whatsapp_messages with this runId, the channel, the returned messages, and discovered (the channel names returned by the reader).
Keep only job-related messages and links.
Never send, reply, join a group, follow a link, or store full channel history.`;

const WHATSAPP_COLLECT = `The portal turns job links into job records during ingest.
After the ingest call, complete_run with the channels read and the jobs created. Do not queue or apply anything; queueing is a separate action in Jobs.`;

const PROFILE = `Read the resume draft and the confirmed profile.
Propose only facts the resume supports. Call record_profile_suggestion for each.
Never write the profile. Complete when every section has been reviewed.`;

const POSTS = `This is a posts run for the Job Finder. It never opens a job or an application form.
Use exactly the chosen keywords in the run config. Do not add or replace them. Never read a keyword that the person did not choose. If the config has no keywords, choose three to six from the confirmed preferences.
Every post must be fully open before you record it: scroll the results until every card is on screen, and click each card's "…see more" control so the whole post text loads. An email is often only in the hidden part.
For each chosen keyword:
1. Check list_cursors for a linkedin-posts cursor with that keyword that is not exhausted and was updated in the last 24 hours. Skip that keyword.
2. Call prepare_task with task posts, this run id, the keyword, the limit, and since-days. Run the returned file once with the browser code tool.
3. Call record_posts with this run id, the keyword, the returned posts, since-days, and the run's negatives as excludeWords. The portal writes the markdown file, extracts emails and roles, and drops any post that contains a negative or has no email.
Never open a post link, a job, or a form. Never follow a link from a post.
Complete_run with the number of keywords read and the number of emails kept.`;

const EMAIL_SEND = `This is an email sender run. It never opens a job, a browser task, or an application form.
The portal created one draft per queued Job Finder email from the one chosen template, with the resume attached.
Call list_email_drafts, then pause_run with reason email_approval and awaitingApproval true, and list each draft recipient in one line.
Never send an email. A person approves each draft, and only the approved-draft send button sends it.`;

const TRACKER = `Run the reviewed tracker task.
Then call record_tracker_count with the verified Applied count and the job ids on that page. The LinkedIn Applied page is the trusted count; never substitute the local number.
Record the number with record_event and complete_run.`;

const LOOPS: Record<string, string> = {
  scrape: SEARCH,
  posts: POSTS,
  "email-send": EMAIL_SEND,
  review: REVIEW,
  auto: AUTO,
  submit: SUBMIT,
  verify: VERIFY,
  generic: GENERIC,
  whatsapp: WHATSAPP,
  profile: PROFILE,
  tracker: TRACKER,
};

export function buildRunPrompt(run: RunJournal): string {
  const { config, authorization } = run;
  const limits = readSettings().limits;
  const usedToday = submittedToday();
  const lines = [
    CONTRACT,
    "",
    `Run id: ${run.id}`,
    `Mode: ${run.mode}`,
    `Kind: ${run.kind}`,
    `Cap: ${config.maxJobs} jobs, ${config.maxPages} pages per keyword.`,
    run.mode === "posts" ? `Posts: up to ${config.maxPosts} per keyword, back ${config.sinceDays} days.` : "",
    run.mode === "email-send"
      ? `Email template: ${config.templateId ?? "none"}. Recipients: ${config.recipientIds.length || "all queued"}.`
      : "",
    run.mode === "scrape" ? "Start with next_search_step. The cursor names the saved page and the seen ids." : "",
    // The daily gate counts the local calendar day. The rolling 24-hour
    // tracker number is a different metric and must not be used as the cap.
    `Submissions today: ${usedToday} of ${limits.maxPerDay}. Remaining today: ${Math.max(0, limits.maxPerDay - usedToday)}.`,
    config.keywords.length ? `Keywords: ${config.keywords.join(", ")}.` : "No keywords; use the stored preferences.",
    config.excludeWords.length
      ? `Negatives (drop any job or post whose text contains one of these): ${config.excludeWords.join(", ")}.`
      : "Negatives: none chosen.",
    config.jobId ? `Target job id: ${config.jobId}.` : "",
    config.applicationId ? `Target application id: ${config.applicationId}.` : "",
    run.mode === "whatsapp"
      ? config.channels.length
        ? `WhatsApp channels: ${config.channels.join(", ")}.`
        : "WhatsApp channels: all channels listed in the Channels tab."
      : "",
    run.mode === "whatsapp" && config.filters.length ? `Keep messages matching any of: ${config.filters.join(", ")}.` : "",
    run.mode === "whatsapp" && config.remoteOnly ? "Only remote-friendly messages were kept." : "",
    run.mode === "whatsapp" && config.linksOnly ? "Only messages with links were kept." : "",
    run.mode === "whatsapp"
      ? config.sinceDays > 0
        ? `Read back ${config.sinceDays} days per channel. Do not scroll further than that window.`
        : "Read the visible window only; do not scroll deeper."
      : "",
    run.mode === "auto" && authorization
      ? `Authorized: LinkedIn Easy Apply only, up to ${authorization.maxApplications} submissions in this run.`
      : "",
    run.mode === "posts" && config.keywords.length
      ? `Chosen keywords: ${config.keywords.join(", ")}. Read only these, in this order.`
      : "",
    "",
    run.mode === "auto" && config.jobId ? AUTO_ONE : LOOPS[run.mode] ?? SEARCH,
    "",
    run.mode === "whatsapp" ? WHATSAPP_COLLECT : "",
    "",
    "Start by calling get_run_context with this run id. End with complete_run or pause_run.",
  ];
  return lines.filter(Boolean).join("\n");
}
