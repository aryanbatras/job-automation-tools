const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const target = 'https://www.linkedin.com/jobs-tracker/?stage=applied';
const nextId = 'pagination-controls-next-button-visible';
const asOf = '2026-11-19T12:00:00.000Z';
const source = fs.readFileSync(path.join(__dirname, '..', 'linkedin', 'automation', 'verify-tracker.js'), 'utf8');
const verify = vm.runInNewContext(source, { URL, Date: class extends Date { static now() { return Date.parse(asOf); } } });

// Only the DOM operations used by the tracker; no browser or network involved.
function matches(node, selector) {
  return selector.split(',').some((part) => {
    const parsed = /^(main )?([a-z][\w-]*)?(?:#([\w-]+))?((?:\[[^\]]+\])*)$/.exec(part.trim());
    assert.ok(parsed, `Unexpected fixture selector: ${part}`);
    const [, main, tag, id, attrs] = parsed;
    if ((main && !node.parentElement?.closest('main')) || (tag && node.tagName !== tag.toUpperCase()) ||
      (id && node.getAttribute('id') !== id)) return false;
    return [...attrs.matchAll(/\[([\w-]+)(?:(\*?=)"([^"]+)"( i)?)?\]/g)].every(([, name, op, value, insensitive]) => {
      const attr = node.getAttribute(name);
      if (attr === null) return false;
      if (!op) return true;
      return op === '=' ? attr === value : (insensitive ? attr.toLowerCase() : attr).includes(value);
    });
  });
}

function el(tag, attrs, ...parts) {
  const children = parts.filter((part) => typeof part !== 'string');
  const node = {
    tagName: tag.toUpperCase(), parts, parentElement: null,
    get innerText() { return parts.map((part) => typeof part === 'string' ? part : part.innerText).join(''); },
    get href() { return this.getAttribute('href'); },
    get disabled() { return this.hasAttribute('disabled'); },
    get value() { throw new Error('Tracker must not read any form value'); },
    getAttribute(name) { return attrs[name] ?? null; },
    hasAttribute(name) { return Object.hasOwn(attrs, name); },
    getClientRects() { return this.closest('[hidden]') ? [] : [{}]; },
    closest(selector) { return matches(this, selector) ? this : this.parentElement?.closest(selector) ?? null; },
    querySelectorAll(selector) {
      return children.flatMap((child) => [...(matches(child, selector) ? [child] : []), ...child.querySelectorAll(selector)]);
    },
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; },
    contains(child) { return child === this || children.some((node) => node.contains(child)); },
  };
  for (const child of children) child.parentElement = node;
  return node;
}

const p = (...parts) => el('p', {}, ...parts);
const time = (value, label) => el('time', { datetime: value }, label);
const job = (id, ...meta) => el('a', { href: `/jobs/view/${id}/?fixture=1` }, p('Synthetic role'),
  ...meta.map((line) => typeof line === 'string' ? p(line) : line));
const next = (attrs = {}) => el('button', { type: 'button', 'data-testid': nextId, ...attrs }, 'Next');
const view = (...items) => ({ items });

function browser(views, initial = { url: 'about:blank', items: [] }) {
  let active = initial;
  let index = 0;
  const calls = { navigations: 0, clicks: 0, waits: 0 };
  const evaluate = (callback, args) => {
    const document = el('html', {}, el('main', {}, ...active.items));
    document.createRange = () => {
      let scope;
      let end;
      const before = (node) => {
        let prefix = '';
        for (const child of node.parts) {
          if (child === end) break;
          if (typeof child === 'string') prefix += child;
          else if (child.contains(end)) { prefix += before(child); break; }
          else prefix += child.innerText;
        }
        return prefix;
      };
      return { selectNodeContents: (node) => { scope = node; }, setEndBefore: (node) => { end = node; }, toString: () => before(scope) };
    };
    return vm.runInNewContext(`(${callback.toString()})(args)`, {
      document, args, location: new URL(active.url ?? target), URL, getComputedStyle: () => ({ visibility: 'visible' }),
    });
  };
  const validTimeout = (timeout) => assert.ok(timeout > 0 && timeout <= 12000);
  return {
    calls,
    url: () => active.url ?? target,
    evaluate,
    async goto(url, { timeout, waitUntil }) {
      assert.equal(url, target);
      validTimeout(timeout);
      assert.equal(waitUntil, 'domcontentloaded');
      calls.navigations += 1;
      active = views[index++];
      return { status: () => active.http ?? 200 };
    },
    async waitForFunction(callback, args, { timeout }) {
      validTimeout(timeout);
      calls.waits += 1;
      const result = evaluate(callback, args);
      if (!result) throw Object.assign(new Error('Private timeout details'), { name: 'TimeoutError' });
      return { jsonValue: async () => result };
    },
    locator(selector) {
      assert.ok(selector.startsWith(`main button[data-testid="${nextId}"][type="button"]`));
      assert.match(selector, /:not\(\[form\]\).*:visible$/);
      return {
        async click({ timeout }) {
          validTimeout(timeout);
          calls.clicks += 1;
          if (views[index]) active = views[index++];
        },
      };
    },
  };
}

const run = async (page) => JSON.parse(JSON.stringify(await verify(page)));
const ids = (result) => result.jobs.map(({ id }) => id);

test('tracker is directly evaluable as an async MCP filename function without a trailing semicolon', () => {
  assert.equal(verify.constructor.name, 'AsyncFunction');
  assert.ok(source.trimEnd().endsWith('}'));
});

test('counts only visible Applied ages strictly below 24h, not Posted ages', async () => {
  const largeId = '9007199254740993';
  const page = browser([view(
    job('1', 'Applied 2m ago', '(Posted 1d ago)'), job(largeId, 'Applied 23h ago(Posted 1d ago)'),
    job('3', 'Applied 24h ago', '(Posted 2m ago)'), job('4', 'Applied 1d ago', '(Posted 1m ago)'),
    el('div', { hidden: '' }, job('5', 'Applied 1m ago')), next(),
  )]);
  const result = await run(page);
  assert.deepEqual(result, { status: 'ok', reason: 'cutoff', count: 2, jobs: [{ id: '1' }, { id: largeId }], pagesScanned: 1, asOf });
  assert.equal(page.calls.clicks, 0);
  assert.equal(page.calls.navigations, 1);
});

test('clicks Next once per qualifying page and deduplicates overlaps before stopping at the first cutoff', async () => {
  const page = browser([
    view(job('1', 'Applied just now'), job('2', 'Applied 10 minutes ago'), job('2', 'Applied 10m ago'), next()),
    view(job('2', 'Applied 10m ago'), job('3', 'Applied 2 hours ago'), job('4', 'Applied a day ago'), next()),
    view(job('5', 'Applied 1d ago')),
  ]);
  const result = await run(page);
  assert.equal(result.status, 'ok');
  assert.equal(result.count, 3);
  assert.equal(result.pagesScanned, 2);
  assert.deepEqual(ids(result), ['1', '2', '3']);
  assert.deepEqual(page.calls, { navigations: 1, clicks: 1, waits: 2 });
});

test('uses a reliable Applied timestamp at the millisecond cutoff, not a nearby Posted time', async () => {
  const page = browser([view(
    job('1', p('Applied ', time('2026-11-18T17:30:00.001+05:30', '1d ago'),
      ' (Posted ', time('2026-11-16T12:00:00Z', '3d ago'), ')')),
    job('2', p('Applied ', time('2026-11-18T12:00:00Z', '23h ago'),
      ' (Posted ', time('2026-11-19T11:00:00Z', '1h ago'), ')')),
    job('3', p('Applied ', time('2026-11-18', '25h ago'))),
    next(),
  )]);
  const result = await run(page);
  assert.deepEqual(ids(result), ['1']);
  assert.equal(result.count, 1);
  assert.equal(result.reason, 'cutoff');
  assert.equal(page.calls.clicks, 0);
});

test('distinguishes explicit empty or old-only results from an unrecognized empty layout', async () => {
  assert.deepEqual(await run(browser([view(p('No applied jobs yet'))])), {
    status: 'ok', reason: 'empty', count: 0, jobs: [], pagesScanned: 1, asOf,
  });
  const old = await run(browser([view(job('1', 'Applied 1d ago'), next({ 'aria-disabled': 'true' }))]));
  assert.equal(old.status, 'ok');
  assert.equal(old.reason, 'no_next');
  assert.equal(old.count, 0);
  const unknown = await run(browser([view(p('Loading tracker'))]));
  assert.equal(unknown.status, 'unknown');
  assert.equal(unknown.count, null);
  assert.deepEqual(unknown.jobs, []);
  assert.match(unknown.reason, /^tracker_not_ready$/);
  assert.doesNotMatch(JSON.stringify(unknown), /Private timeout details/);
});

test('an ambiguous Applied age or non-Applied card cannot trigger Next or claim a complete count', async () => {
  const page = browser([view(job('1', 'Applied yesterday'), job('2', 'Posted 2m ago'), job('3', 'Applied 1h ago'), next())]);
  const result = await run(page);
  assert.equal(result.status, 'partial');
  assert.equal(result.reason, 'uncertain_entries');
  assert.equal(result.count, null);
  assert.deepEqual(result.jobs, [{ id: '3' }]);
  assert.equal(page.calls.clicks, 0);
});

test('does not include contradictory duplicate IDs or follow out-of-order pages', async () => {
  const conflict = browser([view(job('1', 'Applied 2m ago'), job('1', 'Applied 1d ago'), next())]);
  const conflicting = await run(conflict);
  assert.equal(conflicting.status, 'unknown');
  assert.equal(conflicting.reason, 'uncertain_entries');
  assert.equal(conflict.calls.clicks, 0);
  const unordered = browser([view(job('1', 'Applied 2d ago'), job('2', 'Applied 23h ago'), next())]);
  assert.equal((await run(unordered)).reason, 'uncertain_order');
  assert.equal(unordered.calls.clicks, 0);
});

test('no Next or disabled Next completes a recent page; ungrounded and form controls are never clicked', async () => {
  for (const controls of [[], [next({ disabled: '' })]]) {
    const page = browser([view(job('1', 'Applied 1h ago'), ...controls)]);
    assert.deepEqual(await run(page), { status: 'ok', reason: 'no_next', count: 1, jobs: [{ id: '1' }], pagesScanned: 1, asOf });
    assert.equal(page.calls.clicks, 0);
  }
  for (const control of [el('button', { type: 'button' }, 'Next'), el('form', {}, el('input', {}), next()), next({ type: 'submit' })]) {
    const page = browser([view(job('1', 'Applied 1h ago'), control)]);
    assert.equal((await run(page)).reason, 'uncertain_next');
    assert.equal(page.calls.clicks, 0);
  }
});

test('a stalled Next never repeats the click or navigation', async () => {
  const page = browser([view(job('1', 'Applied 5m ago'), job('2', 'Applied 5m ago'), next()),
    view(job('2', 'Applied 6m ago'), job('1', 'Applied 6m ago'), next())]);
  const result = await run(page);
  assert.deepEqual(result, { status: 'partial', reason: 'stalled', count: null, jobs: [{ id: '1' }, { id: '2' }], pagesScanned: 1, asOf });
  assert.deepEqual(page.calls, { navigations: 1, clicks: 1, waits: 2 });
});

test('limits pagination even when every available row qualifies', async () => {
  const page = browser(Array.from({ length: 25 }, (_, i) => view(job(String(i + 1), 'Applied 10m ago'), next())));
  const result = await run(page);
  assert.equal(result.status, 'partial');
  assert.equal(result.reason, 'page_limit');
  assert.equal(result.count, null);
  assert.equal(result.pagesScanned, 20);
  assert.equal(result.jobs.length, 20);
  assert.equal(page.calls.clicks, 19);
});

test('stops without a retry for challenges, errors, and unexpected tracker redirects', async () => {
  const checkpoint = 'https://www.linkedin.com/checkpoint/challenge/opaque';
  const existing = browser([], { url: target, items: [el('div', { role: 'dialog' }, el('h2', {}, 'Security verification'))] });
  assert.equal((await run(existing)).reason, 'challenge');
  assert.equal(existing.calls.navigations, 0);
  const later = browser([view(job('1', 'Applied 1m ago'), next()), { url: checkpoint, items: [] }]);
  const partial = await run(later);
  assert.equal(partial.status, 'partial');
  assert.equal(partial.reason, 'challenge');
  assert.deepEqual(partial.jobs, [{ id: '1' }]);
  assert.equal(later.calls.clicks, 1);

  for (const [fixture, reason] of [
    [{ http: 429, items: [] }, 'tracker_error'],
    [{ url: checkpoint, items: [] }, 'challenge'],
    [view(el('iframe', { src: 'https://fixture.test/captcha' }), job('1', 'Applied 1m ago'), next()), 'challenge'],
    [{ url: 'https://www.linkedin.com/jobs-tracker/?stage=saved', items: [] }, 'unexpected_page'],
    [view(el('div', { role: 'alert' }, 'Something went wrong')), 'tracker_error'],
  ]) {
    const page = browser([fixture]);
    const result = await run(page);
    assert.equal(result.status, 'unknown');
    assert.equal(result.reason, reason);
    assert.equal(result.count, null);
    assert.equal(page.calls.navigations, 1);
    assert.equal(page.calls.clicks, 0);
  }
});
