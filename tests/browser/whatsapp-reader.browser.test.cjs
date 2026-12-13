// The WhatsApp reader parses the real WhatsApp Web DOM: the Channels tab
// drawer, the channel header, and message bubbles. This test serves a fixture
// with the same structure and runs the real reader against it, so the channel
// match, the message parse and every filter are checked on a real page.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const { chromium } = require('playwright');

const source = fs.readFileSync(
  path.join(__dirname, '..', '..', 'whatsapp', 'read-whatsapp-channel.js'),
  'utf8',
);
const reader = vm.runInNewContext(`(${source})`, { URL });

let browser;
test.before(async () => {
  browser = await chromium.launch();
});
test.after(async () => {
  await browser?.close();
});

const bubble = (id, meta, text, links = []) => ({
  id,
  meta,
  text,
  links,
});

function fixture(channels) {
  const data = JSON.stringify(channels);
  return `<!doctype html>
  <html>
    <body>
      <div id="pane-side"></div>
      <button type="button" aria-label="Channels">Channels</button>
      <div aria-label="Channel tab drawer">
        <div role="navigation" aria-label="Channel list">
          ${channels
            .map(
              (channel) =>
                `<div role="listitem" data-name="${channel.name}"><div>${channel.name}</div><div>${channel.unread ?? 1} unread</div></div>`,
            )
            .join("\n")}
        </div>
      </div>
      <div id="main"></div>
      <script>
        const DATA = ${data};
        const render = (channel) => {
          const rows = channel.messages
            .map((message) => {
              const links = (message.links || [])
                .map((url) => '<a href="' + url + '">' + url + '</a>')
                .join(' ');
              const style = message.hidden ? ' style="display:none"' : '';
              return '<div data-id="' + message.id + '"' + style + '>'
                + '<div class="copyable-text" data-pre-plain-text="' + message.meta + '">'
                + '<span class="selectable-text">' + message.text + ' ' + links + '</span>'
                + '</div></div>';
            })
            .join('');
          return '<header><div>' + channel.name + '</div><div>channel info</div></header>'
            + '<div id="conversation">' + rows + '</div>';
        };
        const open = (name) => {
          const channel = DATA.find((item) => item.name === name);
          document.getElementById('main').innerHTML = channel ? render(channel) : '';
        };
        document.querySelectorAll('[role="listitem"]').forEach((row) => {
          row.addEventListener('click', () => open(row.dataset.name));
        });
      </script>
    </body>
  </html>`;
}

async function read(html, options) {
  const context = await browser.newContext({ serviceWorkers: "block" });
  try {
    await context.route("**/*", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: html }),
    );
    const page = await context.newPage();
    await page.goto("https://web.whatsapp.com/");
    return await reader(page, options);
  } finally {
    await context.close();
  }
}

const meta = "[4:33 pm, 11/12/2026] Poster: ";
// Objects from the vm context have a different prototype, so compare plain JSON.
const plain = (value) => JSON.parse(JSON.stringify(value));

test("reads a channel by a loose name and parses sender, time, text and links", async () => {
  const html = fixture([
    {
      name: "Off-Campus Zone Jobs",
      messages: [
        bubble("a1", meta, "Hiring a backend engineer. Apply https://acme.freshteam.com/jobs/1", [
          "https://acme.freshteam.com/jobs/1",
        ]),
        bubble("a2", meta, "Lunch at 2?"),
        bubble("a3", meta, "Join the group https://chat.whatsapp.com/abc", [
          "https://chat.whatsapp.com/abc",
        ]),
      ],
    },
    {
      name: "Friends",
      messages: [bubble("b1", meta, "Hiring a cook https://jobs.example/9", ["https://jobs.example/9"])],
    },
  ]);

  const result = await read(html, { channels: ["Off Campus Zone"], filters: [] });

  assert.equal(result.status, "ok", JSON.stringify(result));
  assert.deepEqual(plain(result.discovered), ["Off-Campus Zone Jobs", "Friends"]);
  // count is what the channel view held; messages is what survived the filter.
  assert.deepEqual(plain(result.channels), [{ channel: "Off-Campus Zone Jobs", status: "ok", count: 3 }]);

  const texts = result.messages.map((message) => message.text);
  assert.equal(texts.length, 1);
  assert.ok(texts[0].includes("backend engineer"));
  assert.deepEqual(plain(result.messages.map((message) => message.sender)), ["Poster"]);
  assert.deepEqual(plain(result.messages[0].links), [
    { url: "https://acme.freshteam.com/jobs/1", label: "" },
  ]);
  // Chatter and a chat invite are not jobs.
  assert.equal(texts.some((text) => text.includes("Lunch")), false);
  assert.equal(result.messages.some((message) => message.links.length === 0), false);
  assert.equal(result.messages.some((message) => message.links.some((link) => link.url.includes("chat.whatsapp"))), false);
});

test("keeps one row per message and skips hidden bubbles", async () => {
  const html = fixture([
    {
      name: "Hiring Now",
      messages: [
        bubble("c1", meta, "Developer role at Acme https://acme.test/job/1", ["https://acme.test/job/1"]),
        bubble("c2", meta, "Developer role at Acme https://acme.test/job/1", ["https://acme.test/job/1"]),
        { ...bubble("c3", meta, "Hidden intern role https://acme.test/job/2", ["https://acme.test/job/2"]), hidden: true },
        bubble("c4", meta, "Internship opening at Beta https://beta.test/jobs/3", ["https://beta.test/jobs/3"]),
      ],
    },
  ]);

  const result = await read(html, { channels: ["Hiring Now"] });

  assert.equal(result.status, "ok", JSON.stringify(result));
  assert.equal(result.messages.length, 2);
  assert.equal(new Set(result.messages.map((message) => message.text)).size, 2);
  assert.equal(result.messages.some((message) => message.text.includes("Hidden intern")), false);
});

test("links only, remote only and custom keywords each drop the wrong message", async () => {
  const html = fixture([
    {
      name: "Remote Jobs",
      messages: [
        bubble("d1", meta, "Remote frontend developer at Acme https://acme.test/jobs/1", [
          "https://acme.test/jobs/1",
        ]),
        bubble("d2", meta, "Backend engineer. Remote Type - Office, Bengaluru https://beta.test/jobs/2", [
          "https://beta.test/jobs/2",
        ]),
        bubble("d3", meta, "Senior backend engineer https://acme.test/jobs/3", [
          "https://acme.test/jobs/3",
        ]),
        bubble("d4", meta, "Walk-in interview tomorrow. Call the office."),
      ],
    },
  ]);

  const linksOnly = await read(html, { channels: ["Remote Jobs"], linksOnly: true });
  assert.equal(linksOnly.status, "ok", JSON.stringify(linksOnly));
  assert.equal(linksOnly.messages.length, 3);
  assert.equal(linksOnly.messages.some((message) => message.text.includes("Walk-in")), false);

  const remoteOnly = await read(html, { channels: ["Remote Jobs"], remoteOnly: true });
  assert.deepEqual(plain(remoteOnly.messages.map((message) => message.text.split(" ")[0])), ["Remote"]);

  const keyword = await read(html, { channels: ["Remote Jobs"], filters: ["senior"] });
  assert.equal(keyword.messages.length, 1);
  assert.ok(keyword.messages[0].text.startsWith("Senior backend"));
});

test("reports a channel that is not in the drawer instead of guessing", async () => {
  const html = fixture([
    { name: "Remote Jobs", messages: [bubble("e1", meta, "Hiring https://acme.test/1", ["https://acme.test/1"])] },
  ]);

  const result = await read(html, { channels: ["NexusHub"] });

  assert.equal(result.status, "channel_not_found");
  assert.equal(result.reason, "no_name_match");
  assert.deepEqual(plain(result.messages), []);
  assert.deepEqual(plain(result.channels), [{ channel: "Remote Jobs", status: "not_requested", count: 0 }]);
});
