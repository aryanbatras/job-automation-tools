const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const { chromium } = require('playwright');
const { bundle } = require('../../linkedin/automation/scripts/task.js');

const origin = 'https://www.linkedin.com';
const jobId = '1000000001';
const otherId = '1000000002';
const searchUrl = `${origin}/jobs/search-results/?keywords=fixture`;
const jobUrl = `${origin}/jobs/view/${jobId}/`;
const otherUrl = `${origin}/jobs/view/${otherId}/`;
const trackerUrl = `${origin}/jobs-tracker/?stage=applied`;

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

async function withFixture(documents, run) {
  // Intercept at context level so verification's separate tracker tab is isolated too.
  const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
  try {
    const navigations = [];
    const fixtures = {
      [searchUrl]: `<main><a href="${otherUrl}">Unrelated search result</a></main>`,
      ...documents,
    };
    await context.route('**/*', (route) => {
      const request = route.request();
      const url = request.url();
      if (request.isNavigationRequest()) navigations.push(url);
      if (!Object.hasOwn(fixtures, url)) return route.abort();
      return route.fulfill({ status: 200, contentType: 'text/html', body: fixtures[url] });
    });
    const page = await context.newPage();
    await page.goto(searchUrl);
    return await run(page, navigations);
  } finally {
    await context.close();
  }
}

function runTask(page, task, parameters = {}, fetch) {
  // Run the MCP bundle directly, without loading the repository's local profile or answers.
  const request = { task, jobId, requestId: randomUUID(), expiresAt: Date.now() + 60_000, ...parameters };
  const workflow = vm.runInNewContext(bundle(request), { URL, AbortSignal, fetch });
  assert.equal(typeof workflow, 'function');
  return workflow(page);
}

function jobHtml({ url = jobUrl, form = '', collapsed = false, submitEffect = 'none' } = {}) {
  return `<!doctype html>
    <title>Fixture Engineer | Fixture Labs | LinkedIn</title>
    <main>
      <header>
        <a href="${url}"><p>Fixture Engineer</p></a>
        <a href="/company/fixture-labs/">Fixture Labs</a>
        <button type="button" id="easy-apply" aria-label="Easy Apply to this job">Easy Apply</button>
        <p id="job-applied" hidden>Applied</p>
      </header>
      <section>
        <h2>About the job</h2>
        <div id="job-details">
          <p>Build tools for synthetic test fixtures.</p>
          <p id="description-tail" ${collapsed ? 'hidden' : ''}>Maintain the offline test harness.</p>
        </div>
        <button type="button" id="expand-description" ${collapsed ? '' : 'hidden'}>&hellip; more</button>
      </section>
      <aside>
        <a href="${otherUrl}">Another role</a>
        <button type="button" id="other-apply" aria-label="Easy Apply to this job">Easy Apply</button>
        <p id="other-applied" hidden>Applied</p>
        <button type="button" id="job-next">Next</button>
      </aside>
    </main>
    <div id="application" role="dialog" aria-label="Apply to Fixture Labs" hidden>
      <h2>Apply to Fixture Labs</h2>
      <form>${form}</form>
    </div>
    <script>
      window.fixtureClicks = [];
      const byId = (id) => document.getElementById(id);
      document.addEventListener('click', ({ target }) => {
        const button = target.closest('button');
        if (!button) return;
        window.fixtureClicks.push(button.id);
        if (button.id === 'expand-description') {
          byId('description-tail').hidden = false;
          button.hidden = true;
        }
        if (button.id === 'easy-apply') byId('application').hidden = false;
        if (button.id === 'form-submit') {
          const effect = ${JSON.stringify(submitEffect)};
          if (effect === 'confirmed') {
            byId('application').hidden = true;
            byId('easy-apply').hidden = true;
            byId('job-applied').hidden = false;
          } else if (effect === 'unrelated') {
            byId('other-applied').hidden = false;
          }
        }
      });
    </script>`;
}

const clicks = (page) => page.evaluate(() => window.fixtureClicks);

async function reviewJob(page) {
  const result = await runTask(page, 'goto');
  assert.equal(result.status, 'reviewed', JSON.stringify(result));
  assert.ok(result.review);
  return result;
}

async function openForm(page) {
  const { review } = await reviewJob(page);
  const result = await runTask(page, 'easy-apply', { review });
  assert.equal(result.status, 'form_open', JSON.stringify(result));
  return { review };
}

test('goto opens only the explicit job URL and returns the expanded description without applying', async () => {
  await withFixture({ [jobUrl]: jobHtml({ collapsed: true }) }, async (page, navigations) => {
    const review = await reviewJob(page);
    assert.equal(page.url(), jobUrl);
    assert.deepEqual(navigations, [searchUrl, jobUrl]);
    assert.equal(review.jobId, jobId);
    assert.equal(review.url, jobUrl);
    assert.equal(review.title, 'Fixture Engineer');
    assert.equal(review.company, 'Fixture Labs');
    assert.match(review.description, /Build tools for synthetic test fixtures\./);
    assert.match(review.description, /Maintain the offline test harness\./);
    assert.equal(review.easyApply, true);
    assert.equal(await page.locator('#application').isVisible(), false);
    assert.deepEqual(await clicks(page), ['expand-description']);
  });
});

test('Easy Apply needs the current review and clicks only the selected job control once', async () => {
  await withFixture({ [jobUrl]: jobHtml() }, async (page, navigations) => {
    const { review } = await reviewJob(page);
    const refused = await runTask(page, 'easy-apply', { review: randomUUID() });
    assert.equal(refused.status, 'review_required');
    assert.deepEqual(await clicks(page), []);

    assert.equal((await runTask(page, 'easy-apply', { review })).status, 'form_open');
    assert.equal(await page.locator('#application').isVisible(), true);
    assert.equal((await runTask(page, 'easy-apply', { review })).status, 'form_open');
    assert.deepEqual(await clicks(page), ['easy-apply']);
    assert.deepEqual(navigations, [searchUrl, jobUrl]);
  });
});

test('Easy Apply takes no action on a redirected job or a conflicting currentJobId', async () => {
  const redirect = `${jobUrl}?fixtureRedirect=1`;
  const conflictingJob = `${jobUrl}?currentJobId=${otherId}`;
  await withFixture({
    [jobUrl]: jobHtml(),
    [otherUrl]: jobHtml({ url: otherUrl }),
    [redirect]: `<script>location.replace(${JSON.stringify(otherUrl)});</script>`,
    [conflictingJob]: jobHtml(),
  }, async (page, navigations) => {
    const { review } = await reviewJob(page);
    await page.goto(redirect, { waitUntil: 'commit' });
    await page.waitForURL(otherUrl, { waitUntil: 'domcontentloaded' });
    assert.equal((await runTask(page, 'easy-apply', { review })).status, 'job_identity_mismatch');
    assert.equal(page.url(), otherUrl);
    assert.deepEqual(await clicks(page), []);

    await page.goto(conflictingJob);
    assert.equal((await runTask(page, 'easy-apply', { review })).status, 'job_identity_mismatch');
    assert.equal(page.url(), conflictingJob);
    assert.deepEqual(await clicks(page), []);
    assert.deepEqual(navigations, [searchUrl, jobUrl, redirect, otherUrl, conflictingJob]);
  });
});

test('an existing search detail pane must carry the selected job ID in both URL and DOM', async () => {
  const selected = `${searchUrl}&currentJobId=${jobId}`;
  const mismatched = `${selected}&fixture=stale`;
  const splitView = (id) => jobHtml().replace('<section>', `<section componentkey="JobDetails_AboutTheJob_${id}">`)
    .replace('<header>', '<div><header>').replace('</section>', '</section></div>');
  await withFixture({ [selected]: splitView(jobId), [mismatched]: splitView(otherId) }, async (page) => {
    await page.goto(selected);
    const { review } = await reviewJob(page);
    assert.equal((await runTask(page, 'easy-apply', { review })).status, 'form_open');
    assert.deepEqual(await clicks(page), ['easy-apply']);

    await page.goto(mismatched);
    assert.equal((await runTask(page, 'easy-apply', { review })).status, 'job_identity_mismatch');
    assert.deepEqual(await clicks(page), []);
  });
});

test('a visible red required-field error stops for handoff even without a native required attribute', async () => {
  const form = `
    <label for="code">Screening code</label><input id="code" aria-describedby="required-error">
    <p id="required-error" role="alert" class="artdeco-inline-feedback--error" style="color: red">This field is required.</p>
    <button type="button" id="form-next">Next</button>`;
  await withFixture({ [jobUrl]: jobHtml({ form }) }, async (page) => {
    const job = await openForm(page);
    const inspected = await runTask(page, 'inspect', job);
    assert.equal(inspected.status, 'field_validation_error');
    assert.equal(inspected.inlineError, true);
    assert.equal(inspected.fields[0].label, 'Screening code');
    assert.ok(inspected.step);

    const result = await runTask(page, 'advance', { ...job, step: inspected.step });
    assert.equal(result.status, 'field_validation_error');
    assert.equal(await page.locator('#required-error').isVisible(), true);
    assert.deepEqual(await clicks(page), ['easy-apply']);
  });
});

test('autofill uses confirmed fixture JSON, and an explicit repair fills only the selected field', async (t) => {
  const email = 'fixture@example.test';
  const code = 'FIXTURE-42';
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'linkedin-tasks-'));
  t.after(() => fs.rm(dataDir, { recursive: true, force: true }));
  const answers = path.join(dataDir, 'answers.json');
  const repair = path.join(dataDir, 'repair.json');
  const answersUrl = 'http://127.0.0.1:43123/task-data';
  const repairUrl = 'http://127.0.0.1:43124/task-data';
  const dataToken = randomUUID();
  await Promise.all([
    fs.writeFile(answers, JSON.stringify([{ label: 'email address', value: email, source: 'confirmed_profile' }])),
    fs.writeFile(repair, JSON.stringify({ label: 'screening code', value: code })),
  ]);
  const fetchFixture = async (url, { headers }) => {
    const file = { [answersUrl]: answers, [repairUrl]: repair }[String(url)];
    assert.ok(file, 'only fixture JSON is available');
    assert.equal(headers.Authorization, `Bearer ${dataToken}`);
    return new Response(await fs.readFile(file, 'utf8'), { headers: { 'Content-Type': 'application/json' } });
  };
  const form = `
    <label for="email">Email address</label><input type="email" id="email" required>
    <label for="code">Screening code</label><input id="code" required>
    <label for="note">Optional note</label><input id="note">
    <button type="button" id="form-next">Next</button>`;
  await withFixture({ [jobUrl]: jobHtml({ form }) }, async (page) => {
    const job = await openForm(page);
    const filled = await runTask(page, 'autofill', { ...job, dataUrl: answersUrl, dataToken }, fetchFixture);
    assert.equal(filled.status, 'needs_answers', JSON.stringify(filled));
    assert.deepEqual(filled.missing, ['Screening code']);
    assert.deepEqual(filled.autofilled, [{ field: 1, label: 'Email address', source: 'confirmed_profile' }]);
    assert.equal(await page.locator('#email').inputValue(), email);
    assert.equal(await page.locator('#code').inputValue(), '');
    assert.equal(JSON.stringify(filled).includes(email), false);

    const field = filled.fields.find(({ label }) => label === 'Screening code').field;
    const repaired = await runTask(page, 'fill', { ...job, step: filled.step, field, dataUrl: repairUrl, dataToken }, fetchFixture);
    assert.equal(repaired.status, 'ready_to_advance', JSON.stringify(repaired));
    assert.equal(repaired.repaired, 'Screening code');
    assert.equal(await page.locator('#code').inputValue(), code);
    assert.equal(await page.locator('#email').inputValue(), email);
    assert.equal(await page.locator('#note').inputValue(), '');
    assert.equal(JSON.stringify(repaired).includes(code), false);
    assert.deepEqual(await clicks(page), ['easy-apply']);
  });
});

const finalForm = `
  <label for="code">Screening code</label><input id="code" value="FIXTURE-READY" required>
  <button type="button" id="form-submit">Submit application</button>`;

test('submit clicks the final control once and reports the selected job confirmation', async () => {
  await withFixture({ [jobUrl]: jobHtml({ form: finalForm, submitEffect: 'confirmed' }) }, async (page) => {
    const job = await openForm(page);
    const { status, step } = await runTask(page, 'inspect', job);
    assert.equal(status, 'ready_to_submit');
    assert.deepEqual(await clicks(page), ['easy-apply']);

    const result = await runTask(page, 'submit', { ...job, step });
    assert.equal(result.status, 'submitted');
    assert.equal(result.jobId, jobId);
    assert.equal(await page.locator('#job-applied').isVisible(), true);
    assert.deepEqual(await clicks(page), ['easy-apply', 'form-submit']);
  });
});

test('a red error after Next is repaired on the same job, then the tracker verifies that ID', async () => {
  const form = `
    <label for="code">Screening code</label><input id="code" value="FORMAT-REJECTED" required>
    <p id="field-error" style="color:red" hidden>Enter the code in the required format.</p>
    <button type="button" id="form-next" aria-label="Continue to next step">Next</button>
    <button type="button" id="form-submit" aria-label="Submit your application" hidden>Submit application</button>
    <script>
      const code = document.getElementById('code');
      const error = document.getElementById('field-error');
      const next = document.getElementById('form-next');
      const submit = document.getElementById('form-submit');
      next.addEventListener('click', () => {
        if (code.value === 'FIXTURE-42') { next.hidden = true; submit.hidden = false; }
        else error.hidden = false;
      });
      code.addEventListener('change', () => { error.hidden = true; });
      submit.addEventListener('click', () => { document.getElementById('application').hidden = true; });
    </script>`;
  await withFixture({
    [jobUrl]: jobHtml({ form }),
    [trackerUrl]: `<main><a href="${jobUrl}"><p>Fixture Engineer</p><p>Applied 2m ago</p></a></main>`,
  }, async (page, navigations) => {
    const job = await openForm(page);
    const initial = await runTask(page, 'inspect', job);
    assert.equal(initial.status, 'ready_to_advance');
    const red = await runTask(page, 'advance', { ...job, step: initial.step });
    assert.equal(red.status, 'field_validation_error');
    assert.deepEqual(await clicks(page), ['easy-apply', 'form-next']);
    assert.equal((await runTask(page, 'goto', { jobId: otherId })).status, 'application_open');

    const answer = { ...job, step: red.step, field: 1, dataUrl: 'http://127.0.0.1:43124/task-data', dataToken: randomUUID() };
    const respond = (label) => async () => Response.json({ label, value: 'FIXTURE-42' });
    const wrongField = await runTask(page, 'fill', answer, respond('some other question'));
    assert.equal(wrongField.status, 'field_identity_mismatch');
    const repaired = await runTask(page, 'fill', answer, respond('screening code'));
    assert.equal(repaired.status, 'ready_to_advance');
    const ready = await runTask(page, 'advance', { ...job, step: repaired.step });
    assert.equal(ready.status, 'ready_to_submit');
    const submitted = await runTask(page, 'submit', { ...job, step: ready.step });
    assert.equal(submitted.status, 'submission_unverified');
    assert.deepEqual(await clicks(page), ['easy-apply', 'form-next', 'form-next', 'form-submit']);
    assert.deepEqual(navigations, [searchUrl, jobUrl]);

    const blocked = await runTask(page, 'goto', { jobId: otherId });
    assert.equal(blocked.status, 'submission_unverified');
    assert.equal(blocked.pendingJobId, jobId);
    const verified = await runTask(page, 'verify', job);
    assert.equal(verified.status, 'submitted');
    assert.deepEqual(Array.from(verified.verifiedBy), ['applied_tracker']);
    assert.equal(verified.tracker.count, 1);
    assert.equal(await page.evaluate(() => localStorage.getItem('jat:pending-submission')), null);
    assert.equal(page.url(), jobUrl);
  });
});

test('unrelated Applied UI and tracker entries cannot verify a submit, and it is never retried', async () => {
  await withFixture({
    [jobUrl]: jobHtml({ form: finalForm, submitEffect: 'unrelated' }),
    [trackerUrl]: `<main><a href="${otherUrl}"><p>Another role</p><p>Applied 2m ago</p></a></main>`,
  }, async (page) => {
    const job = await openForm(page);
    const { status, step } = await runTask(page, 'inspect', job);
    assert.equal(status, 'ready_to_submit');

    const result = await runTask(page, 'submit', { ...job, step });
    assert.equal(result.status, 'submission_unverified');
    assert.equal(await page.locator('#other-applied').isVisible(), true);
    assert.equal(await page.locator('#form-submit').isVisible(), true);
    assert.deepEqual(await clicks(page), ['easy-apply', 'form-submit']);

    const retry = await runTask(page, 'submit', { ...job, step });
    assert.notEqual(retry.requestId, result.requestId);
    assert.equal(retry.status, 'submission_unverified');
    const verification = await runTask(page, 'verify', job);
    assert.equal(verification.status, 'submission_unverified');
    assert.equal(verification.tracker.status, 'ok');
    assert.equal(verification.tracker.count, 1);
    assert.equal(verification.tracker.inTracker, false);
    assert.equal(page.url(), jobUrl);
    assert.deepEqual(await clicks(page), ['easy-apply', 'form-submit']);
  });
});
