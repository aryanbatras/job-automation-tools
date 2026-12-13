// Reads recruiter posts from the LinkedIn content search. Read-only: it never
// opens a post, a job, or a form.

const POST_MAX_TEXT = 4000;
const POST_MAX_SCROLLS = 25;

const postSearchUrl = ({ keyword, sinceDays }) => {
  const url = new URL('https://www.linkedin.com/search/results/content/');
  url.searchParams.set('keywords', keyword);
  url.searchParams.set('sortBy', '"date_posted"');
  if (sinceDays > 0 && sinceDays <= 1) url.searchParams.set('datePosted', '"past-24h"');
  else if (sinceDays > 0 && sinceDays <= 7) url.searchParams.set('datePosted', '"past-week"');
  else if (sinceDays > 0 && sinceDays <= 30) url.searchParams.set('datePosted', '"past-month"');
  return url.toString();
};

// "3d" -> 3, "2w" -> 14, "5mo" -> 150, "1y" -> 365, "just now" -> 0.
const parseAgeDays = (value) => {
  const raw = String(value ?? '').toLowerCase().trim();
  if (!raw) return null;
  if (/just now|now\b|^today$|^\d+\s*s\b/.test(raw)) return 0;
  if (/^\d+\s*m$/.test(raw)) return 0;
  const match = raw.match(/(\d+)\s*(mo|month|months?|w|week|weeks?|d|day|days?|h|hour|hours?|y|yr|year|years?)\b/);
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return null;
  const unit = match[2];
  if (/^(h|hour)/.test(unit)) return 0;
  if (/^(d|day)/.test(unit)) return amount;
  if (/^(w|week)/.test(unit)) return amount * 7;
  if (/^(mo|month)/.test(unit)) return amount * 30;
  return amount * 365;
};

const activityId = (value) => String(value ?? '').match(/urn:li:activity:(\d{8,25})/)?.[1] ?? '';

// The content search renders each post as a componentkey card. There is no
// public permalink before a post is opened, so the author profile is the
// reference and a stable text hash is the id.
const collectPosts = async (page) =>
  page.evaluate(({ maxText }) => {
    const hash = (value) => {
      let out = 5381;
      for (let index = 0; index < value.length; index += 1) {
        out = ((out << 5) + out + value.charCodeAt(index)) >>> 0;
      }
      return out.toString(16).padStart(8, '0');
    };
    const footer = /^(like|comment|repost|send|activate to view|\d[\d,]*\s+(reactions?|comments?|reposts?))\b/i;
    const roots = [...document.querySelectorAll('[componentkey]')].filter((node) => {
      const text = node.innerText || '';
      return text.trim().length > 150 && node.querySelector('a[href*="/in/"]') && /\b(Follow|Following)\b/.test(text);
    });
    const cards = new Map();
    for (const root of roots) {
      const text = (root.innerText || '').trim();
      if (!text) continue;
      const key = hash(text.slice(0, 400));
      if (cards.has(key)) continue;
      const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
      const authorLine = lines[0] === 'Feed post' ? 1 : 0;
      const author = (lines[authorLine] || '').replace(/\s*•.*$/, '').slice(0, 120);
      const ageIndex = lines.findIndex((line, index) =>
        index > authorLine && /^(now|just now|today|yesterday|\d+\s*[a-z]+)\b/i.test(line) && line.includes('•'));
      const ageText = ageIndex >= 0 ? lines[ageIndex].split('•')[0].trim().slice(0, 40) : '';
      const body = [];
      for (let index = (ageIndex >= 0 ? ageIndex + 1 : authorLine + 1); index < lines.length; index += 1) {
        if (/^(follow|following)$/i.test(lines[index])) continue;
        // A leftover expansion label is chrome, never post text.
        if (/^(?:…|\.{2,3})?\s*(?:see|show|read|view)?\s*more$/i.test(lines[index])) continue;
        if (footer.test(lines[index])) break;
        body.push(lines[index]);
      }
      const profile = root.querySelector('a[href*="/in/"]')?.href || '';
      // A failed expansion must never leave the "… more" control in the text.
      const full = body
        .join('\n')
        .replace(/(?:…|\.{2,3})\s*more\s*[\s\u200b-\u200d\ufeff]*$/i, '')
        .replace(/^[\s\u200b-\u200d\ufeff]+|[\s\u200b-\u200d\ufeff]+$/g, '')
        .trim();
      cards.set(key, {
        id: `p-${key}`,
        url: profile,
        author,
        ageText,
        text: full.slice(0, maxText),
      });
    }
    return [...cards.values()].filter((post) => post.text);
  }, { maxText: POST_MAX_TEXT });

// LinkedIn cuts a long post at "…see more". The email is often below that
// cut, so every card is opened before its text is read.
// LinkedIn labels the control "… more" on most posts and "see more" on some.
// It is sometimes a button and sometimes the truncated text span itself, so
// the marker is found in the page, then clicked with a real Playwright click:
// a synthetic .click() is ignored by some cards.
const expandPosts = async (page) => {
  const marked = await page.evaluate(() => {
    const tail = /(?:…|\.{2,3})?\s*(?:see|show|read|view)?\s*more\s*$/i;
    const clean = (value) =>
      String(value ?? '').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim();
    document.querySelectorAll('[data-jat-more]').forEach((node) => node.removeAttribute('data-jat-more'));
    let count = 0;
    for (const root of document.querySelectorAll('[componentkey]')) {
      if ((root.innerText || '').trim().length < 150 || root.getAttribute('aria-expanded') === 'true') continue;
      const controls = [...root.querySelectorAll('button, [role="button"], span[tabindex]')].filter((node) => {
        const label = clean(node.getAttribute('aria-label') || node.innerText || '');
        if (!tail.test(label) || node.getAttribute('aria-expanded') === 'true' || node.disabled) return false;
        // A long label is post text, not a short expansion control. Accept it
        // only when the page marks the node itself as a collapsed control.
        if (label.length > 32 && node.getAttribute('aria-expanded') === null) return false;
        return node.getClientRects().length > 0;
      });
      // The shortest label is the tightest control around the marker.
      controls.sort((a, b) =>
        clean(a.getAttribute('aria-label') || a.innerText || '').length -
        clean(b.getAttribute('aria-label') || b.innerText || '').length);
      const button = controls[0];
      if (!button) continue;
      button.setAttribute('data-jat-more', '');
      count += 1;
    }
    return count;
  });
  if (!marked) return 0;
  let clicked = 0;
  for (const handle of await page.$$('[data-jat-more]')) {
    try {
      await handle.click({ timeout: 2_000 });
      clicked += 1;
    } catch {
      // A card that moved is opened on the next pass.
    }
    await handle.evaluate((node) => node.removeAttribute('data-jat-more')).catch(() => {});
  }
  return clicked;
};

const readPosts = async (page, request) => {
  const stop = await beforeNavigation(page);
  if (stop) return stop;
  const preferences = await readLocalData(request);
  const keyword = String(request.keyword ?? '').trim();
  const search = { ...(preferences || {}), keywords: keyword };
  const url = new URL(postSearchUrl({ keyword, sinceDays: request.sinceDays }));
  if (search.location) url.searchParams.set('location', String(search.location));
  if (search.geoId) url.searchParams.set('geoId', String(search.geoId));
  await navigate(page, url.toString());

  const onPosts = async () => {
    const status = await siteStatus(page);
    if (status !== 'ok') return status;
    const current = new URL(page.url());
    if (!/^\/search\/results\/content\/?$/.test(current.pathname)) return 'posts_redirected';
    return 'ok';
  };
  let state = await onPosts();
  if (state !== 'ok') return { status: state };

  // The search renders its cards after the first paint. Wait for one real
  // post before scrolling; an early empty read is not an empty result.
  const ready = async () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[componentkey]')].some((node) => {
        const text = node.innerText || '';
        return text.trim().length > 150 && node.querySelector('a[href*="/in/"]') && /\b(Follow|Following)\b/.test(text);
      }),
    );
  const waitUntil = Date.now() + 15_000;
  while (Date.now() < waitUntil && !(await ready())) await page.waitForTimeout(500);
  const loaded = await onPosts();
  if (loaded !== 'ok') return { status: loaded };

  const limit = Math.max(1, Math.min(100, Number(request.limit) || 80));
  const seen = new Map();
  // A card can collapse again when a later click scrolls the list, so the
  // longer text for the same post always wins.
  const merge = (found) => {
    let added = 0;
    for (const post of found) {
      const current = seen.get(post.id);
      if (!current) {
        seen.set(post.id, { ...post, ageDays: parseAgeDays(post.ageText) });
        added += 1;
      } else if (post.text.length > current.text.length) {
        seen.set(post.id, { ...current, text: post.text, ageText: post.ageText });
      }
    }
    return added;
  };
  let emptyScrolls = 0;
  // The first cards are already on screen. Open them before the first read.
  if (await expandPosts(page)) await page.waitForTimeout(500);
  for (let scroll = 0; scroll < POST_MAX_SCROLLS; scroll += 1) {
    let added = merge(await collectPosts(page));
    if (seen.size >= limit) break;
    emptyScrolls = added === 0 ? emptyScrolls + 1 : 0;
    if (emptyScrolls >= 6) break;
    // The results can scroll in a lazy container, in the window, or in both.
    // Move every scrollable ancestor of a card, then the window.
    const moved = await page.evaluate(() => {
      const containers = new Set();
      for (const card of document.querySelectorAll('[componentkey]')) {
        let node = card.parentElement;
        while (node && node !== document.body) {
          const style = window.getComputedStyle(node);
          if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 20) {
            containers.add(node);
          }
          node = node.parentElement;
        }
      }
      for (const node of containers) {
        node.scrollTop = Math.min(node.scrollHeight, node.scrollTop + Math.max(node.clientHeight, 800));
      }
      window.scrollBy(0, Math.max(800, window.innerHeight));
      return containers.size;
    });
    await page.waitForTimeout(moved ? 1_500 : 2_000);
    // New cards arrive cut. Open, read, and read again after a short settle:
    // a card that collapses again has already given its full text.
    for (let round = 0; round < 2; round += 1) {
      const clicked = await expandPosts(page);
      if (clicked) await page.waitForTimeout(600);
      added += merge(await collectPosts(page));
      if (seen.size >= limit || !clicked) break;
    }
    const next = await onPosts();
    if (next !== 'ok') return { status: next };
  }

  // The last cards arrive after the final scroll. Open and read them once more.
  for (let round = 0; round < 2; round += 1) {
    const clicked = await expandPosts(page);
    if (clicked) await page.waitForTimeout(600);
    merge(await collectPosts(page));
    if (seen.size >= limit || !clicked) break;
  }

  const posts = [...seen.values()].slice(0, limit);
  return {
    status: posts.length ? 'ok' : 'no_posts_read',
    keyword,
    sinceDays: request.sinceDays,
    posts,
    truncated: seen.size >= limit,
  };
};

if (typeof module === 'object' && module.exports) {
  module.exports = { activityId, parseAgeDays, postSearchUrl };
}
