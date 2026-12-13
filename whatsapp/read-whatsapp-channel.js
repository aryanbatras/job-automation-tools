async (page, options = {}) => {
  const wanted = (Array.isArray(options.channels) ? options.channels : [options.channel])
    .map((value) => String(value || '').trim())
    .filter(Boolean)
    .slice(0, 20)
    .map((value) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim());
  const filters = Array.isArray(options.filters)
    ? options.filters.map((value) => String(value).trim().toLowerCase()).filter(Boolean)
    : [];
  const remoteOnly = options.remoteOnly === true;
  const linksOnly = options.linksOnly === true;
  const JOB_WORDS = /(hiring|job|role|position|opening|vacanc|apply|engineer|developer|designer|intern|salary|remote|onsite|hybrid|freelance|contract|opportunit)/i;
  const REMOTE_WORDS = /\b(remote|wfh|work from home|work-from-home|anywhere)\b/i;
  // "Remote Type - Office" is not a remote job.
  const REMOTE_NEGATED = /\bremote\b[^\n]{0,20}\b(office|onsite|on-site|hybrid|no)\b/i;
  const isRemote = (text) =>
    String(text || '')
      .split('\n')
      .some((line) => REMOTE_WORDS.test(line) && !REMOTE_NEGATED.test(line));
  const NON_JOB_HOSTS = /(^|\.)(chat\.whatsapp\.com|wa\.me|whatsapp\.com|instagram\.com|youtube\.com|youtu\.be|facebook\.com|x\.com|twitter\.com|t\.me)$/i;

  if (new URL(page.url()).hostname !== 'web.whatsapp.com') {
    await page.goto('https://web.whatsapp.com/', { waitUntil: 'domcontentloaded', timeout: 45_000 }).catch(() => {});
  }

  const loggedOut = async () => page.evaluate(() => {
    const text = document.body?.innerText || '';
    return Boolean(document.querySelector('canvas[aria-label*="Scan" i], canvas[aria-label*="QR" i], [data-testid="qrcode"]')) ||
      /scan (the )?qr|link with phone number|log in with phone number/i.test(text);
  });
  const chatReady = async () => page.evaluate(() =>
    Boolean(document.querySelector('#pane-side')) || Boolean(document.querySelector('#main header')));

  // WhatsApp Web restores a saved session in a few seconds and shows a QR
  // frame while it does. Only a QR that stays on screen is a real logout, so
  // a slow load is not reported as "needs login".
  let qrSince = 0;
  const deadline = Date.now() + 75_000;
  while (Date.now() < deadline) {
    if (await chatReady()) break;
    if (await loggedOut()) {
      if (!qrSince) qrSince = Date.now();
      if (Date.now() - qrSince > 8000) {
        return { status: 'needs_login', reason: 'qr_visible', channel: '', channels: [], discovered: [], messages: [], links: [] };
      }
    } else {
      qrSince = 0;
    }
    await page.waitForTimeout(1000);
  }
  if (!(await chatReady())) {
    return { status: 'not_ready', reason: 'chat_not_ready', channel: '', channels: [], discovered: [], messages: [], links: [] };
  }

  const normalize = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  const channelsButton = page.locator('button[aria-label="Channels"]').first();
  const drawer = page.locator('[aria-label="Channel tab drawer"]').first();
  const list = drawer.locator('[role="navigation"][aria-label="Channel list"] [role="listitem"]');

  // The drawer opens before its rows render. Wait for rows instead of
  // treating the first empty frame as a missing channel.
  let rows = 0;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (!(await drawer.count()) && (await channelsButton.count())) {
      await channelsButton.click({ timeout: 5000 }).catch(() => {});
    }
    rows = await list.count().catch(() => 0);
    if (rows > 0) break;
    await page.waitForTimeout(1000);
  }

  if (rows === 0) {
    const opened = (await drawer.count()) > 0;
    return {
      status: opened ? 'channel_list_unavailable' : 'not_ready',
      reason: 'channel_list_slow',
      channel: '',
      channels: [],
      discovered: [],
      messages: [],
      links: [],
    };
  }

  const discovered = await list.evaluateAll((items) =>
    items.map((item) => {
      const name = (item.innerText || '').split('\n')[0].trim();
      return name;
    }).filter(Boolean));

  // Exact name, then either name inside the other, then every word of the
  // wanted name present. "Off Campus Zone" matches "Off-Campus Zone Jobs".
  const matches = (name) => {
    const candidate = normalize(name);
    if (!candidate) return false;
    return wanted.some((word) => {
      if (!word) return false;
      if (candidate === word || candidate.includes(word) || word.includes(candidate)) return true;
      const tokens = word.split(' ').filter(Boolean);
      return tokens.length > 1 && tokens.every((token) => candidate.includes(token));
    });
  };

  const selected = wanted.length ? discovered.filter(matches) : discovered;

  if (selected.length === 0) {
    return {
      status: 'channel_not_found',
      reason: 'no_name_match',
      channel: '',
      channels: discovered.map((name) => ({ channel: name, status: 'not_requested', count: 0 })),
      discovered,
      messages: [],
      links: [],
    };
  }

  const cleanText = (value) =>
    String(value || '')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !/^\d{1,2}:\d{2}\s?(am|pm)$/i.test(line))
      .join('\n')
      .trim();

  async function headerTitle() {
    return page.evaluate(() => {
      const header = document.querySelector('#main header');
      return (header?.innerText || '').split('\n')[0].trim();
    });
  }

  async function readChannel(name) {
    const item = list.filter({ hasText: name }).first();
    if (!(await item.count())) return { status: 'channel_not_found', title: '', messages: [] };
    await item.click({ timeout: 5000 }).catch(() => {});
    // A channel view also needs a moment before its header and messages render.
    let title = '';
    for (let attempt = 0; attempt < 10; attempt += 1) {
      title = await headerTitle().catch(() => '');
      if (title) break;
      await page.waitForTimeout(700);
    }
    if (!title) {
      await item.click({ timeout: 5000 }).catch(() => {});
      for (let attempt = 0; attempt < 6; attempt += 1) {
        title = await headerTitle().catch(() => '');
        if (title) break;
        await page.waitForTimeout(700);
      }
    }
    if (!normalize(title).includes(normalize(name))) {
      return { status: 'channel_mismatch', title, messages: [] };
    }

    const messages = [];
    const seen = new Set();
    let stable = 0;
    for (let round = 0; round < 8; round += 1) {
      const batch = await page.evaluate(() => {
        const main = document.querySelector('#main');
        if (!main) return [];
        const items = [];
        for (const node of main.querySelectorAll('.copyable-text')) {
          const rect = node.getBoundingClientRect ? node.getBoundingClientRect() : { width: 1, height: 1 };
          if (!rect || !rect.width || !rect.height) continue;
          const holder = node.closest('[data-id]');
          if (!holder) continue;
          const id = holder.getAttribute('data-id');
          const meta = node.getAttribute('data-pre-plain-text') || '';
          if (!id || !meta) continue;
          const text = (node.innerText || '').trim();
          const links = [...holder.querySelectorAll('a[href]')]
            .map((anchor) => anchor.href)
            .filter((url) => /^https?:\/\//i.test(url));
          items.push({ id, meta, text, links });
        }
        return items;
      });
      let added = 0;
      for (const item of batch) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        added += 1;
        const match = item.meta.match(/^\[(.+?)\]\s*(.*?):\s*$/);
        messages.push({
          sender: (match?.[2] || '').trim(),
          at: (match?.[1] || '').trim(),
          text: cleanText(item.text),
          links: item.links,
        });
      }
      stable = added === 0 ? stable + 1 : 0;
      if (stable >= 2) break;
      await page.evaluate(() => {
        const main = document.querySelector('#main');
        if (!main) return;
        const panes = [...main.querySelectorAll('div')].filter((node) => node.scrollHeight > node.clientHeight + 200);
        for (const pane of panes) pane.scrollTop = 0;
      });
      await page.waitForTimeout(900);
    }
    return { status: 'ok', title, messages };
  }

  const channelResults = [];
  const collected = [];
  for (const name of selected) {
    const result = await readChannel(name);
    if (result.status !== 'ok') {
      channelResults.push({ channel: name, status: result.status, count: 0 });
      continue;
    }
    for (const message of result.messages) collected.push({ channel: result.title, ...message });
    channelResults.push({ channel: result.title, status: 'ok', count: result.messages.length });
  }

  const kept = collected
    .map((message) => {
      const textLinks = (message.text.match(/https?:\/\/[^\s<>"']+/gi) || []).map((url) => url.replace(/[),.]+$/, ''));
      const links = [...new Set([...message.links, ...textLinks])]
        .filter((url) => {
          try {
            return !NON_JOB_HOSTS.test(new URL(url).hostname);
          } catch {
            return false;
          }
        })
        .map((url) => ({ url: url.slice(0, 600), label: '' }));
      return { ...message, links };
    })
    .filter((message) => {
      const haystack = `${message.text} ${message.links.map((link) => link.url).join(' ')}`;
      if (linksOnly && message.links.length === 0) return false;
      if (remoteOnly && !isRemote(haystack)) return false;
      if (filters.length) return filters.some((filter) => haystack.toLowerCase().includes(filter));
      return message.links.length > 0 || JOB_WORDS.test(haystack);
    });

  // One row per text, newest first is not needed: the channel view already
  // orders them. Cap the output so a long channel stays readable.
  const keptText = new Set();
  const capped = kept
    .filter((message) => {
      if (!message.text || keptText.has(message.text)) return false;
      keptText.add(message.text);
      return true;
    })
    .slice(0, 100)
    .map((message) => ({ ...message, text: message.text.slice(0, 3500) }));

  const found = channelResults.filter((item) => item.status === 'ok');
  return {
    status: found.length > 0 ? 'ok' : 'channel_not_found',
    reason: found.length > 0 ? 'ok' : 'channel_view_not_opened',
    channel: found.map((item) => item.channel).join(', ').slice(0, 120),
    channels: channelResults,
    discovered,
    count: capped.length,
    messages: capped,
    links: capped.flatMap((message) => message.links),
  };
}
