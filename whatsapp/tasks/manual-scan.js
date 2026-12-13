async (page) => (async (page, options = {}) => {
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
    await page.goto('https://web.whatsapp.com/', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  }

  const deadline = Date.now() + 45_000;
  const loggedOut = async () => page.evaluate(() => {
    const text = document.body?.innerText || '';
    return Boolean(document.querySelector('canvas[aria-label*="Scan" i], canvas[aria-label*="QR" i], [data-testid="qrcode"]')) ||
      /scan (the )?qr|link with phone number|log in with phone number/i.test(text);
  });
  const chatReady = async () => page.evaluate(() =>
    Boolean(document.querySelector('#pane-side')) || Boolean(document.querySelector('#main header')));

  while (Date.now() < deadline) {
    if (await loggedOut()) return { status: 'needs_login', channel: '', channels: [], messages: [], links: [] };
    if (await chatReady()) break;
    await page.waitForTimeout(1000);
  }
  if (!(await chatReady())) return { status: 'not_ready', channel: '', channels: [], messages: [], links: [] };

  const normalize = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  const channelsButton = page.locator('button[aria-label="Channels"]').first();
  if (await channelsButton.count()) {
    await channelsButton.click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(1500);
  }

  const drawer = page.locator('[aria-label="Channel tab drawer"]').first();
  const list = drawer.locator('[role="navigation"][aria-label="Channel list"] [role="listitem"]');
  if (!(await list.count())) {
    return { status: 'channel_list_unavailable', channel: '', channels: [], messages: [], links: [] };
  }

  const discovered = await list.evaluateAll((items) =>
    items.map((item) => {
      const name = (item.innerText || '').split('\n')[0].trim();
      return name;
    }).filter(Boolean));

  const selected = wanted.length
    ? discovered.filter((name) => wanted.some((word) => normalize(name).includes(word) || word.includes(normalize(name))))
    : discovered;

  if (selected.length === 0) {
    return {
      status: 'channel_not_found',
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

  async function readChannel(name) {
    const item = list.filter({ hasText: name }).first();
    if (!(await item.count())) return { status: 'channel_not_found', title: '', messages: [] };
    await item.click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(1800);

    const title = await page.evaluate(() => {
      const header = document.querySelector('#main header');
      return (header?.innerText || '').split('\n')[0].trim();
    });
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
    })
    .map((message) => ({ ...message, text: message.text.slice(0, 3500) }));

  const found = channelResults.filter((item) => item.status === 'ok');
  return {
    status: found.length > 0 ? 'ok' : 'channel_not_found',
    channel: found.map((item) => item.channel).join(', ').slice(0, 120),
    channels: channelResults,
    discovered,
    count: kept.length,
    messages: kept,
    links: kept.flatMap((message) => message.links),
  };
})(page, {"channels":["NexusHub"],"filters":[],"remoteOnly":false,"linksOnly":false})