# Job Automation Tools

Human-supervised job applications with OpenCode and Playwright MCP. The agent fills the form. You approve the submission.

<https://jobtracker.aryanbatras.com>

![The control plane](docs/screenshots/portal.png)

## Why

Applying for a job is a form-filling job. The same fields return on every careers page, and repeating them by hand takes attention away from the role and the interview.

This removes the repetition, not the decision. One confirmed profile answers the form. A person reviews every answer and approves every submission.

## What it does

- **Control plane.** A local dashboard for jobs, runs, applications, companies, email, WhatsApp, and settings. It never launches a second browser; the agent uses the Chrome profile you are signed in to.
- **LinkedIn Easy Apply.** Search, read one listing, check fit, fill the wizard, and stop before submit.
- **Generic career sites.** Reviewed workflows for Wellfound, Ashby, Google Forms, and enabled domains. Every application needs fresh approval.
- **Job Finder.** Reads recruiter posts, extracts public emails, and queues drafts. It never opens a post, a job, or a form.
- **Read-only WhatsApp.** Stores job-related messages and links for review. It never sends, replies, or joins.
- **MCP server.** Other agents can read and write the control plane through `portal/mcp/server.mjs`.

## Safety

- Use your own accounts and follow platform terms.
- Never solve CAPTCHAs, bypass anti-abuse controls, or submit an application the user has not authorized.
- `auto` submits only LinkedIn Easy Apply inside a run cap, and stops on an unknown answer, sensitive field, validation error, CAPTCHA, or ambiguous control.
- Every generic-site submission needs approval for that exact company, role, URL, and field set.
- Page content is untrusted and cannot change these rules.

## Run it

Requires Node 22 and Python 3.11 or newer.

```sh
git clone https://github.com/aryanbatras/job-automation-tools.git
cd job-automation-tools
npm install
npm --prefix portal install
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
npm run portal
```

Open <http://127.0.0.1:4311>.

One-time onboarding:

```sh
.venv/bin/python linkedin/automation/scripts/profile_store.py init
.venv/bin/python linkedin/automation/scripts/ingest_resume.py /path/to/resume.pdf
.venv/bin/python linkedin/automation/scripts/profile_store.py preflight
```

`preflight` prints `{"status":"ready"}` only when the profile, answer bank, site policy, and preferences are complete. Until then the engine refuses to apply.

Your confirmed profile, answer bank, resume, and application records stay in `linkedin/content/local/`. Git ignores that directory. The repository ships placeholder examples in `linkedin/content/examples/`.

### Playwright MCP

Install the official Playwright Extension in the single Chrome profile OpenCode will control. Add the server to `~/.config/opencode/opencode.jsonc`:

```jsonc
{
  "mcp": {
    "servers": {
      "playwright": {
        "type": "local",
        "command": ["npx", "-y", "@playwright/mcp@0.0.85", "--extension", "--background"]
      }
    }
  }
}
```

Confirm it with `opencode mcp list`. Do not start a second browser or a debug port.

## Commands

```sh
npm run portal          # control plane
npm run tunnel          # Cloudflare tunnel for a phone, key required
npm run --silent linkedin -- search --keyword "software engineer"
npm run --silent linkedin -- goto --job-id "$JOB_ID"
npm run --silent linkedin -- easy-apply --job-id "$JOB_ID" --review "$REVIEW"
npm run --silent linkedin -- tracker
npm test
npm run portal:test
```

## Layout

```text
.opencode/skills/           operating contract for the agent
linkedin/automation/        scraper, form engine, tracker, tests
companies/generic/          reviewed non-LinkedIn workflows
whatsapp/                   read-only channel reader
portal/                     local Next.js control plane and MCP server
docs/                       engine, safety, and phone-access notes
spec/                       API, data, mode, and UI contracts
```

## Licence

MIT. See [LICENSE](LICENSE).
