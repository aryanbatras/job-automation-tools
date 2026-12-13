# Testing

## Layers

### 1. Existing engine tests

```sh
npm test
.venv/bin/python -m unittest discover -s tests/python -v
npm run test:browser
```

These must keep passing. Do not weaken them.

### 2. Portal unit tests

Use Node's built-in test runner or Vitest in `portal/`. Pure server modules, no Next server.

Cover:
- settings validation and defaults;
- mode gates (auto requires authorization, LinkedIn-only, caps);
- job ID and URL parsing;
- job upsert and dedupe;
- job status transitions;
- run lifecycle and one-active-run;
- daily cap counting;
- application normalization and no answer values;
- tracker sync;
- task bridge argument validation and preflight gate;
- fixed-key file access and path traversal rejection;
- profile suggestion path application;
- SSE event bus.

### 3. Portal API tests

Call route handlers directly with `Request` objects. Cover:
- loopback/same-origin middleware;
- `POST /api/runs` authorization and disclosure gates;
- `POST /api/runs/:id/approve` requires `awaiting_approval`;
- `POST /api/profile` rejects sensitive statuses without an explicit value;
- `POST /api/applications/ingest` dedupes;
- `POST /api/whatsapp/messages/:id/promote` rejects unknown link shapes;
- error shapes.

### 4. UI tests

Use Testing Library for:
- Start run dialog disables auto without authorization;
- auto mode shows LinkedIn-only note;
- profile sensitive field requires an explicit status;
- application `submission_unverified` shows a blocking banner;
- empty states.

No real application is submitted in tests.

### 5. MCP tests

- initialize, tools/list, tools/call;
- unknown method;
- `prepare_task` rejects invalid run/task/job IDs;
- `prepare_task` blocks submit without approval;
- `record_application` rejects answer values;
- MCP server refuses a non-loopback URL;
- tool schemas are valid JSON Schema.

### 6. Build and type checks

```sh
npm --prefix portal run typecheck
npm --prefix portal run build
npm --prefix portal test
```

## Live verification

Run in order, with the owner present.

1. **Doctor** — preflight ready, Playwright MCP configured, OpenCode reachable.
2. **Scrape** — one keyword, one page, max 2 jobs. Verify jobs appear, no form click, run completes.
3. **AI review** — one suitable job, max 1. Verify form fills, stops at review, no submit, application `awaiting_approval`.
4. **Approve & submit** — only with the owner's explicit approval for that exact job. Verify `submitted` and tracker evidence.
5. **Auto apply** — one LinkedIn job, max 1, owner present. Verify one submit, one verify, no retry.
6. **Company inspect** — one supported company job. Verify fields, stop before submit.
7. **WhatsApp** — channel open, read-only. Verify job links appear and no message is sent.
8. **MCP** — `opencode mcp list` shows `job-automation`; call `get_status` and `list_jobs`.
9. **Restart recovery** — stop the portal during a run; restart; run shows `interrupted`, no auto-resume.

## Review focus

These are the highest-risk inputs and the tests that pin them:

1. **A page with a red validation error.** The run must pause, keep the same job, and never open another. Test: `field_validation_error` handler in `runs.test`.
2. **A submit timeout with no confirmation.** The run must record `submission_unverified` and block another application. Test: submit result normalizer.
3. **A job URL with a lookalike host or malformed ID.** Reject without navigation. Test: LinkedIn URL parser.
4. **An answer value in a log or application record.** Redact or reject. Test: event sanitizer and application normalizer.
5. **Two start requests racing.** Only one run starts. Test: run store lock.

## Commands

```sh
npm --prefix portal install
npm --prefix portal run dev
npm --prefix portal run typecheck
npm --prefix portal test
npm --prefix portal run build
```

Root:

```sh
npm run portal
npm run mcp:jobs
npm test
npm run test:browser
.venv/bin/python -m unittest discover -s tests/python -v
```
