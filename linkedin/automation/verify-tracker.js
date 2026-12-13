async (page) => {
  // MCP filename contract: { status, reason, count, jobs, pagesScanned, asOf }.
  // `ok` is exact, including zero. `partial` has positive evidence but incomplete
  // coverage; `unknown` has none and is not a zero. Both have count: null.
  // jobs contains only distinct, confirmed recent { id: string } entries. Even
  // on partial, presence verifies a pending ID; absence never proves no application.
  // asOf is the ISO cutoff reference; pagesScanned counts consumed tracker pages.
  const target = 'https://www.linkedin.com/jobs-tracker/?stage=applied';
  const origin = new URL(target).origin;
  const gatePath = '^/(?:checkpoint|challenge|captcha|authwall|login|uas/login|signup)(?:/|$)';
  const nextSelector = 'main button[data-testid="pagination-controls-next-button-visible"]';
  const formScope = 'form, [role="form"], [role="dialog"]';
  const day = 24 * 60 * 60 * 1000;
  const maxPages = 20;
  const start = Date.now();
  const deadline = start + 40000;
  const asOf = new Date(start).toISOString();
  const recent = new Set();
  const byId = new Map();
  let pagesScanned = 0;

  const finish = (reason, exact = false) => ({
    status: exact ? 'ok' : recent.size ? 'partial' : 'unknown',
    reason,
    count: exact ? recent.size : null,
    jobs: Array.from(recent, (id) => ({ id })),
    pagesScanned,
    asOf,
  });
  const timeLeft = () => deadline - Date.now();
  const timeout = (limit) => Math.max(1, Math.min(limit, timeLeft()));
  const atGate = () => {
    const url = new URL(page.url());
    return /(?:^|\.)linkedin\.com$/i.test(url.hostname) && new RegExp(gatePath, 'i').test(url.pathname);
  };

  // Self-contained for Playwright's browser-side serialization.
  const scan = ({ origin, gatePath, nextSelector, formScope, start, day, previous, probe }) => {
    const url = new URL(location.href);
    if (/(?:^|\.)linkedin\.com$/i.test(url.hostname) && new RegExp(gatePath, 'i').test(url.pathname)) return { stop: 'challenge' };
    if (url.origin !== origin || !/^\/jobs-tracker\/?$/.test(url.pathname)) return { stop: 'unexpected_page' };

    const all = (scope, selector) => Array.from(scope.querySelectorAll(selector));
    const visible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible' &&
      !el.closest('[hidden], [aria-hidden="true"], [inert]');
    const text = (el) => (el.innerText || '').replace(/\s+/g, ' ').trim();
    const safe = (el) => visible(el) && !el.closest(formScope);
    const challenge = 'iframe[src*="captcha" i], iframe[src*="arkoselabs" i], iframe[title*="captcha" i], iframe[title*="security verification" i], #captcha-container, #challenge-dialog, [data-testid*="captcha" i]';
    const headings = all(document, 'h1, h2, [role="alert"]').filter(visible);
    if (all(document, challenge).some(visible) || headings.some((el) =>
      /^(?:security verification|(?:let.s do a )?quick security check|(?:please )?verify (?:that )?you are human|sign in to continue)[.!]?$/i.test(text(el)))) return { stop: 'challenge' };
    if (probe) return {};
    if (url.searchParams.getAll('stage').join(',') !== 'applied') return { stop: 'unexpected_page' };

    const main = document.querySelector('main');
    if (!main || !visible(main)) return null;
    if (headings.some((el) => main.contains(el) &&
      /\b(?:something went wrong|(?:unable|failed) to load|couldn.t load|temporarily unavailable|try again later)\b/i.test(text(el)))) return { stop: 'tracker_error' };
    if (main.getAttribute('aria-busy') === 'true' || all(main, '[aria-busy="true"], [role="progressbar"]').some(safe)) return null;

    const links = 'a[href*="/jobs/view/"]';
    const idOf = (link) => {
      try {
        const href = new URL(link.href, url);
        return href.origin === origin ? /^\/jobs\/view\/(\d+)\/?$/.exec(href.pathname)?.[1] ?? null : null;
      } catch { return null; }
    };
    const absolute = (value) => {
      // Only an unambiguous timestamp with a timezone and time of day is exact.
      if (!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value || '')) return null;
      const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
      const stamp = Date.parse(value);
      return Number.isFinite(stamp) && date.toISOString().startsWith(value.slice(0, 10)) ? stamp : null;
    };
    const relative = (label) => {
      if (/^(?:just now|now)$/i.test(label)) return [0, 60000];
      const match = /^(\d+|an?)\s*([a-z]+)\s+ago$/i.exec(label);
      if (!match) return null;
      const amount = /^an?$/i.test(match[1]) ? 1 : Number(match[1]);
      const unit = match[2].toLowerCase();
      const units = [
        [/^(?:s|secs?|seconds?)$/, 1000], [/^(?:m|mins?|minutes?)$/, 60000],
        [/^(?:h|hrs?|hours?)$/, day / 24], [/^(?:d|days?)$/, day], [/^(?:w|wks?|weeks?)$/, 7 * day],
        [/^(?:mos?|months?)$/, 28 * day, 31 * day], [/^(?:y|yrs?|years?)$/, 365 * day, 366 * day],
      ];
      const entry = units.find(([pattern]) => pattern.test(unit));
      return entry && Number.isSafeInteger(amount) ? [amount * entry[1], (amount + 1) * (entry[2] || entry[1])] : null;
    };
    const appliedLabel = /^Applied(?:\s*:\s*|\s+)(.+)$/i;
    const ageOf = (scope) => {
      const stamps = [absolute(scope.getAttribute('data-applied-at'))];
      const ages = [];
      // The live Applied label is a paragraph within the job card anchor. Never
      // read a Posted timestamp even when both dates share the same paragraph.
      for (const line of all(scope, 'p, time[datetime], [data-applied-at]').filter(safe)) {
        const match = appliedLabel.exec(text(line));
        if (!match) continue;
        const age = relative(match[1].split(/\(\s*Posted\b/i)[0].trim());
        if (age) ages.push(age);
        stamps.push(absolute(line.getAttribute('data-applied-at')));
        if (line.tagName === 'TIME') stamps.push(absolute(line.getAttribute('datetime')));
        for (const time of all(line, 'time[datetime]').filter(safe)) {
          const prefix = document.createRange();
          prefix.selectNodeContents(line);
          prefix.setEndBefore(time);
          if (/^Applied(?:\s+at)?\s*:?$/i.test(prefix.toString().trim())) stamps.push(absolute(time.getAttribute('datetime')));
        }
      }
      const exact = [...new Set(stamps.filter((stamp) => stamp !== null))];
      if (exact.length) return exact.length === 1 && exact[0] <= start ? [start - exact[0], start - exact[0]] : null;
      if (!ages.length || new Set(ages.map((age) => age.join(','))).size !== 1) return null;
      return ages[0];
    };
    const cards = all(main, links).filter(safe).map((link) => ({ link, id: idOf(link) }));
    const key = [...new Set(cards.map(({ id }) => id))].sort().join(',');
    if (key === previous) return null;

    // A generic Next label alone is not authorization to click a control.
    const namedNext = (el) => /^next(?: page| results)?$/i.test((el.getAttribute('aria-label') || text(el)).trim());
    const buttons = all(document, nextSelector).filter(visible);
    const otherNext = all(main, 'button, a[rel="next"], [role="button"]').some((el) =>
      safe(el) && !buttons.includes(el) && (namedNext(el) || el.getAttribute('rel') === 'next'));
    let next = otherNext ? 'uncertain' : 'end';
    if (buttons.length) {
      const [button] = buttons;
      next = 'uncertain';
      if (buttons.length === 1 && !otherNext && safe(button) && namedNext(button) &&
        button.getAttribute('type') === 'button' && !button.hasAttribute('form')) {
        next = button.disabled || button.getAttribute('aria-disabled') === 'true' ? 'end' : 'ready';
      }
    }
    if (!cards.length) {
      const empty = next === 'end' && all(main, 'h1, h2, h3, p, [role="status"]').some((el) => safe(el) &&
        /^(?:no applied jobs(?: yet)?|no jobs in (?:the )?applied stage|you (?:haven.t|have not) applied to any jobs(?: yet)?)[.!]?$/i.test(text(el)));
      return empty ? { empty: true } : null;
    }
    return { rows: cards.map(({ link, id }) => ({ id, age: id ? ageOf(link) : null })), next, key };
  };

  let previous = null;
  let oldest = 0;
  const params = { origin, gatePath, nextSelector, formScope, start, day };
  try {
    if (atGate()) return finish('challenge');
    if (page.url().startsWith(`${origin}/jobs-tracker`) &&
      (await page.evaluate(scan, { ...params, probe: true })).stop === 'challenge') return finish('challenge');
    const response = await page.goto(target, { waitUntil: 'domcontentloaded', timeout: timeout(12000) });
    if (atGate()) return finish('challenge');
    if (response && response.status() >= 400) return finish('tracker_error');

    for (let i = 0; i < maxPages; i += 1) {
      if (timeLeft() <= 0) return finish('time_limit');
      const handle = await page.waitForFunction(scan, { ...params, previous }, { timeout: timeout(7000), polling: 150 });
      const view = await handle.jsonValue();
      if (view.stop) return finish(view.stop);
      if (view.empty) {
        if (previous !== null) return finish('stalled');
        pagesScanned += 1;
        return finish('empty', true);
      }
      if (previous !== null && !view.rows.some(({ id }) => id && !byId.has(id))) return finish('stalled');
      pagesScanned += 1;

      let uncertain = false;
      let ordered = true;
      let sawOutside = false;
      for (const { id, age } of view.rows) {
        const within = age && age[0] < day && age[1] <= day;
        const outside = age && age[0] >= day;
        if (!id || (!within && !outside)) {
          uncertain = true;
          continue;
        }
        if (sawOutside && within) ordered = false;
        if (outside) sawOutside = true;
        if (byId.has(id)) {
          if (byId.get(id) !== within) {
            uncertain = true;
            // Contradictory evidence for this ID is not a confirmed application age.
            recent.delete(id);
            byId.set(id, null);
          }
          continue;
        }
        if (age[1] < oldest || (oldest >= day && within)) ordered = false;
        oldest = Math.max(oldest, age[0]);
        byId.set(id, within);
        if (within) recent.add(id);
      }
      if (uncertain) return finish('uncertain_entries');
      if (view.next === 'end') return finish('no_next', true);
      if (!ordered) return finish('uncertain_order');
      if (view.rows.at(-1).age[0] >= day) return finish('cutoff', true);
      if (view.next !== 'ready') return finish('uncertain_next');
      if (i + 1 === maxPages) return finish('page_limit');
      if (timeLeft() <= 0) return finish('time_limit');

      previous = view.key;
      await page.locator(`${nextSelector}[type="button"]:not([form]):not(form *, [role="form"] *, [role="dialog"] *):visible`)
        .click({ timeout: timeout(4000) });
    }
  } catch (error) {
    try { if (atGate()) return finish('challenge'); } catch { /* No active page. */ }
    if (timeLeft() <= 0) return finish('time_limit');
    if (error?.name === 'TimeoutError') return finish(previous === null ? 'tracker_not_ready' : 'stalled');
    return finish('tracker_error');
  }
  return finish('page_limit');
}
