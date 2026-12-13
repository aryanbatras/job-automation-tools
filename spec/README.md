# Job Automate Specification

This folder is the implementation contract for the Job Automate control plane. Read it with `DESIGN.md` and `PLAN.md`.

| File | Contents |
|---|---|
| `architecture.md` | Runtime shape, repository layout, execution flow, failure recovery. |
| `data-model.md` | Every JSON file and field the portal reads or writes. |
| `api.md` | HTTP API routes, inputs, outputs, and errors. |
| `modes-and-runs.md` | Run modes, prompts, state transitions, approval gates. |
| `mcp.md` | The `job-automation` MCP server, tools, and agent permissions. |
| `ui.md` | Pages, components, visual system, interaction rules. |
| `safety.md` | Hard stops, privacy, authorization, and verification rules. |
| `testing.md` | Test layers, commands, and live verification sequence. |

## Source of truth

- Confirmed personal data: `linkedin/content/local/`.
- Portal runtime data: `portal/data/` (ignored).
- Application history: `linkedin/content/local/applications.json` and `linkedin/content/local/applications/<id>.json`.
- Browser work: reviewed files under `linkedin/automation/`, `companies/generic/`, and `whatsapp/`.
- The dashboard never invents a second application record or a second profile store.

## Status

Design approved. Implementation follows `PLAN.md`.
