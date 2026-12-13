# Portal capability audit — 2026-12-12

## What is strong

| Area | Current capability | Reliability |
| --- | --- | --- |
| LinkedIn scrape | Keyword search, page limits, deterministic scoring, stored descriptions | Good for read-only discovery; depends on LinkedIn DOM |
| LinkedIn apply | Manual, assisted review, or run-authorized Easy Apply with hard stops | Strong guardrails; live selectors are the main fragility |
| WhatsApp | Read-only channel reader, channel/keyword/remote/link filters, message store, job creation from job links | Good deterministic extraction; limited by one job per message and a 200-message window |
| Job tracker | Status, outcome, follow-up, archive, per-row edit/delete, applied tick | Solid; source lanes now separate LinkedIn, WhatsApp, company, and manual jobs |
| Email | Gmail-in-Chrome queue by default, optional SMTP, templates with visible placeholders, resume attachment | Strong policy model; sending still depends on a signed-in browser |
| Settings | Separate routed sections with back navigation and a section overview | Improved; no live MCP probe yet |

## What is weak

1. **Source pipelines are still one shared tracker.** Source lanes help, but a WhatsApp lead and a LinkedIn Easy Apply job still share one status model. They need different next actions.
2. **WhatsApp relationship is one message to one job.** A digest with several links creates only the first job. The message card now links to the created job and back, but multi-job parsing is missing.
3. **WhatsApp has no read cursor.** Re-reading a channel is idempotent by message hash, but the reader still scans the whole visible window and keeps at most 200 messages.
4. **Channel discovery happens during a read.** Names are saved from the reader and offered as checkboxes next time, but the first run must open WhatsApp Web before the list appears.
5. **LinkedIn automation is DOM-dependent.** No live health probe. The UI shows configuration status, not a verified browser connection.
6. **AI apply availability is config-derived.** Playwright MCP presence plus runner-agent presence, not a live capability test.
7. **Email auto-draft needs a scraped recipient.** Jobs without an address ask for one; Gmail queue also needs an active browser session.
8. **Verification is manual.** Unit tests cover logic; there is no browser E2E or screenshot regression suite.

## How to make it very strong

1. **Split pipelines by source.** Keep the tracker as the shared record, but give LinkedIn, WhatsApp, and company sites their own queue view and next action. A WhatsApp lead should offer “open source message, verify link, queue”; a LinkedIn job should offer “review, apply”.
2. **Parse WhatsApp digests.** Extract every job link per message, deduplicate by URL, and store a message-to-many-jobs relation. Show each created job inside the message card.
3. **Add per-channel cursors.** Persist the last seen message id/time per channel and read forward only. Keep the hash check as a second guard.
4. **Discover channels without a read.** Add a cheap “list channels” browser task that opens WhatsApp Web, reads the channel drawer, and saves names. The read dialog then always has real options.
5. **Add a live browser health check.** One button that opens a blank page through Playwright MCP and records the result. Use the same signal for AI apply availability.
6. **Track outcomes, not just statuses.** Add counters for source, read attempts, jobs per read, recipient found, draft queued, sent, replies, and failures. Show them on Automation.
7. **Add browser E2E tests.** Cover the WhatsApp filter dialog, message-to-job navigation, settings section routing, and the mobile dock at a real viewport.
8. **Keep the hard-stop model.** Never relax LinkedIn stop-only, per-application approval, no-retry submit, or visible unresolved placeholders.

## Fixed in this pass

- WhatsApp read dialog now lists saved channels as checkboxes, with an explicit “all channels” choice and custom-name input.
- Read defaults (channels, keywords, remote-only, links-only, mode) persist in `preferences.json` and are shown on the WhatsApp page.
- Remote detection is explained and shown per message and per past attempt.
- Jobs from WhatsApp link to the source message; message cards link back to the created job.
- Collected jobs and past read attempts are cards with real navigation, not single rows.
- Settings is split into overview, Engine, Email, MCP, Phone access, System, and Site policies, with a back button and section nav on every page.
- Tailscale and the remote tunnel were removed. Phone access is same-network only, gated by a local access key and a QR pairing link.
- The mobile dock center button is flat: no glow, shadow, or ring.
- Jobs has source lanes for LinkedIn, WhatsApp, company sites, and manual entries.
