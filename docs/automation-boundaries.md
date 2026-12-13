# Automation boundaries

The system has two layers. Keep them separate.

## Deterministic layer

These paths never call a model. The same input gives the same output.

- Job ids from a URL (`linkedin-<numeric id>`, `whatsapp-<host>-<digest>`).
- Duplicate check: before a job is added, the store looks up the same URL. An open (not archived)
  job is linked to the message and not added again. An archived job is not a duplicate.
- Company name from message text, requirement lines from a description, remote detection.
- Run gates: one active run, preflight, daily cap, per-application approval, unverified block.
- Run ids: `run-<day>-<month>-<year>-<n>`, where `n` counts the runs started that day.
- WhatsApp read window: the reader stops scrolling at the saved date and drops older messages.
- Answer bank matching and the preflight checks.

If a task can be a rule, write it as a rule. Do not send it to a model.

## Agentic layer

These paths use the configured OpenCode model and must stop on doubt.

- Review of a full job description against the confirmed profile.
- Form field mapping from confirmed profile facts and answer-bank entries.
- Choosing one candidate from a search page.
- Writing a run summary.

The agent may read confirmed data. It may not invent an answer. Legal, eligibility,
demographic, salary, and consent answers always come from the person.

## Chat

`/chat` is the main page and the OpenCode bridge. With Tools on, its agent
(`.opencode/agents/portal-chat.md`) reads files, runs shell commands, and calls the
`job-automation` MCP tools, so it can start a run with `POST /api/runs` and report the
result. Tools off uses `portal-chat-plain.md`, which denies every tool and only answers
questions. Skills load the project skill files. Model, Tools, and Skills are chosen in
the chat bar next to Send. The agent does not edit files, push, deploy, or send messages.

## Runs and scraped jobs

Every run has a readable id. A job created by a run stores that `runId`. The run page lists
those jobs, so each result points back to the run that found it. The WhatsApp ingest links an
existing open job to the message instead of creating a second copy.
