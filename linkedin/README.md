# LinkedIn Easy Apply

The LLM selects one job and checks the full listing against the confirmed profile. No browser script chooses candidates, opens another job after an error, or runs an application batch.

## Run one task

Start with `/linkedin-jobs software engineer` in Kilo, or use the commands below. Each command prepares, but does not run, one browser task. Run the returned `filename` once with Microsoft Playwright MCP's `browser_run_code_unsafe` on the existing signed-in Chrome profile. Accept only the result with that command's `requestId`.

```sh
npm run --silent linkedin -- search --keyword "software engineer"
npm run --silent linkedin -- goto --job-id "$JOB_ID"
npm run --silent linkedin -- easy-apply --job-id "$JOB_ID" --review "$REVIEW"
```

`search`, `autofill`, and `fill` start a short-lived local data service. Run those with a tracked process or a separate terminal so MCP can consume the data as soon as the filename is printed. The service is bound to loopback, serves one authorized request, and closes within 90 seconds. Values are not embedded in the MCP filename or source.

| Task | Arguments | Result |
| --- | --- | --- |
| `search` | `--keyword "python developer" [--page 2]` | Reads one results page with the user's filters; returns candidates and any `filterWarnings`. |
| `goto` | `--job-id ID` | Opens the explicit job URL. Returns description, listing details, and `review` token, or stops if the description is unavailable. The LLM decides fit here. |
| `easy-apply` | `--job-id ID --review TOKEN` | Opens just that job's Easy Apply form. Does not fill it, advance, or submit. |
| `inspect` | `--job-id ID --review TOKEN` | Returns field numbers, labels, required/filled state, validation state, and `step` token. Does not return answers. |
| `autofill` | `--job-id ID --review TOKEN` | Fills supported blanks on the current step from confirmed data only. Leaves a red form untouched. |
| `fill` | `--job-id ID --review TOKEN --step STEP --field N --answer-file PATH` | Repairs just one field on the same job and step using a confirmed answer. |
| `advance` | `--job-id ID --review TOKEN --step STEP` | Clicks Next or Review once if the current step is valid. Returns the next state or a handoff. |
| `submit` | `--job-id ID --review TOKEN --step STEP` | Clicks Submit once for this job and checks its job-page status. The LLM must follow with `verify`. |
| `verify` | `--job-id ID [--review TOKEN]` | Checks the selected job header and scans the Applied tracker in a separate tab. A skipped job or a different ID is not evidence. |
| `tracker` | None | Counts distinct IDs strictly under 24 hours by Applied age. Reads the next page only when the last entry is under 24 hours. |
| `posts` | `--keyword "react developer" [--limit 80] [--since-days 7]` | Reads recruiter posts from the content search. Returns the author, age, and text of each post. Never opens a post. |

The Job Finder run takes the `posts` result and calls `record_posts`. The portal then writes one markdown dump under `linkedin/content/local/posts/`, extracts emails and roles, and applies the timeline and exclusion rules. You can also run the reader alone:

```sh
npm run --silent linkedin -- posts --keyword "react developer" --limit 80 --since-days 7
```

LinkedIn sometimes drops filters from the search URL. Treat `filterWarnings` as unconfirmed, then check the full listing for any affected requirements before applying.

Use the latest `step` from the same open form. To repair a field, use an ignored JSON file under `linkedin/content/local/task-input/` in this format:

```json
{"label":"Exact field label","value":"Confirmed answer","confirmed":true,"source":"user confirmation"}
```

Do not invent answers or convert a prior guess into a confirmed fact. If a needed control is unsupported, use the same form UI with a known answer, or stop for the user. Only reuse an answer after recording it with `profile_store.py record-answer`. If LinkedIn leaves a lazy description blank in a background tab, make that same job tab active, then run `goto` for the same ID. Do not apply from a title or a partial description.

## Verification

After `submit`, run `verify` even if the immediate job-page check succeeded. `submission_unverified` means **do not click Submit again**. An open form stays open. If the tracker returns `partial` or `unknown`, its `count` is `null`, not zero. A positively matched ID can still verify an application in a partial scan.

After settling the current job, the LLM can explicitly select another candidate or run another keyword/page search. See [the workflow contract](../docs/engine-spec.md) for state and verification rules.

```sh
npm test
npm run test:browser
```

`build.js` now builds synthetic regression fixtures only. The old `dist/linkedin-apply.js` batch entry point is retired.
