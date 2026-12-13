// Bundled into individual Playwright MCP task files by task.js.
const LINKEDIN = 'https://www.linkedin.com';
const jobUrl = (id) => `${LINKEDIN}/jobs/view/${id}/`;
const isSearchPage = (url) => url.origin === LINKEDIN && /^\/jobs\/search(?:-results)?\/?$/.test(url.pathname);
const isJobPage = (page, id) => {
  const url = new URL(page.url());
  const selected = url.searchParams.getAll('currentJobId');
  return url.origin === LINKEDIN && (url.pathname.replace(/\/$/, '') === `/jobs/view/${id}`
    ? selected.every((value) => value === id) : isSearchPage(url) && selected.length === 1 && selected[0] === id);
};
const actionDeadline = () => Date.now() + 35_000;

const siteStatus = (page) => page.evaluate(() => {
  if (location.origin !== 'https://www.linkedin.com') return 'unexpected_site';
  if (/^\/(checkpoint|challenge|captcha|login|uas|authwall)(\/|$)/i.test(location.pathname) ||
      document.querySelector('iframe[src*="captcha" i], iframe[src*="arkoselabs" i], iframe[src*="turnstile" i], iframe[title*="security verification" i], #challenge-dialog, #captcha-container, [data-sitekey]')) {
    return 'human_intervention_required';
  }
  if (localStorage.getItem('jat:pending-submission')) return 'submission_unverified';
  if ([...document.querySelectorAll('dialog[open], [role="dialog"]')].some((node) =>
    node.getClientRects().length && /(?:^|\n)\s*Apply to\b/i.test(node.getAttribute('aria-label') || node.innerText || ''))) {
    return 'application_open';
  }
  const id = location.pathname.match(/^\/jobs\/view\/(\d+)\/?$/)?.[1];
  if (id && localStorage.getItem(`jat:submission-attempt:${id}`) &&
      !localStorage.getItem(`jat:submission-verified:${id}`)) return 'submission_unverified';
  return 'ok';
});

const beforeNavigation = async (page) => {
  if (!page.url().startsWith(`${LINKEDIN}/`)) return null;
  const status = await siteStatus(page);
  if (status === 'ok') return null;
  if (status === 'submission_unverified') {
    const pendingJobId = await page.evaluate(() => localStorage.getItem('jat:pending-submission') ||
      location.pathname.match(/^\/jobs\/view\/(\d+)\/?$/)?.[1]);
    return { status, pendingJobId };
  }
  return { status };
};

const navigate = (page, url) => page.goto(url, { waitUntil: 'domcontentloaded', timeout: 10_000 });

// This runs in the local MCP server, not in the browser or in the job page.
const readLocalData = async ({ dataUrl, dataToken }) => {
  try {
    if (!/^http:\/\/127\.0\.0\.1:\d+\/task-data$/.test(dataUrl || '') || !dataToken) throw new Error();
    const response = await fetch(dataUrl, {
      headers: { Authorization: `Bearer ${dataToken}` }, redirect: 'error', signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok) throw new Error();
    return await response.json();
  } catch {
    throw new Error('local_task_data_unavailable');
  }
};

// Short, read-only observations while the page settles; never repeat a click.
const observe = async (page, read, waiting, timeoutMs) => {
  const until = Date.now() + timeoutMs;
  let result;
  do {
    try {
      result = await read();
      if (!waiting.includes(result.status)) return result;
    } catch (error) {
      if (!/execution context was destroyed|cannot find context/i.test(String(error))) throw error;
      result = { status: 'page_changed' };
    }
    if (Date.now() >= until) break;
    await page.waitForTimeout(200);
  } while (Date.now() < until);
  return result || { status: 'page_changed' };
};

const runTask = async (page, request, action) => {
  const { requestId, jobId, task } = request;
  if (request.expiresAt < Date.now()) return { requestId, jobId, status: 'expired_request' };
  try {
    return { requestId, jobId, ...await action(page, { ...request, deadline: actionDeadline() }) };
  } catch (error) {
    // Never echo exceptions: form errors and local paths can include answers.
    const reason = error?.message === 'local_task_data_unavailable' ? error.message : 'browser_or_local_data_error';
    return { requestId, jobId, status: ['submit', 'verify'].includes(task) ? 'submission_unverified' : 'task_failed', reason };
  }
};
