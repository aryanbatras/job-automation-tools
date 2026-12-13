// The posts reader must open every cut post before it reads it: the contact
// email is usually below the "… more" cut. This test runs the real bundled
// posts task against a fixture of the content search.

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const test = require("node:test");
const vm = require("node:vm");

const { chromium } = require("playwright");
const { bundle } = require("../../linkedin/automation/scripts/task.js");

const searchBase = "https://www.linkedin.com/search/results/content/";

let browser;
test.before(async () => {
  browser = await chromium.launch();
});
test.after(async () => {
  await browser?.close();
});

const filler = "We build developer tools for small teams and we ship every week. ".repeat(3);

function card({ name, age, before, after, email }) {
  return `<div componentkey="post-${name.replace(/\W/g, "")}">
    <a href="https://www.linkedin.com/in/${name.replace(/\W/g, "").toLowerCase()}/">${name}</a>
    <p>${age} • Visible to anyone</p>
    <button type="button">Follow</button>
    <p>${filler}</p>
    <p>${before}<span id="tail-${name.replace(/\W/g, "")}" hidden> ${after} Write to ${email}</span></p>
    <button type="button" class="more">… more</button>
    <p>Like Comment Repost Send</p>
  </div>`;
}

function fixture(cards) {
  return `<!doctype html><html><head><meta charset="utf-8"></head><body><main>${cards.join("\n")}</main>
  <script>
    document.querySelectorAll("button.more").forEach((button) => {
      button.addEventListener("click", () => {
        const tail = button.parentElement.querySelector("span[id^=tail-]");
        if (tail) tail.hidden = false;
        button.remove();
      });
    });
  </script></body></html>`;
}

async function readPosts(html, parameters = {}) {
  const context = await browser.newContext({ serviceWorkers: "block" });
  try {
    await context.route("**/*", (route) => {
      if (route.request().resourceType() !== "document") return route.abort();
      return route.fulfill({ status: 200, contentType: "text/html", body: html });
    });
    const page = await context.newPage();
    await page.goto(searchBase);
    const request = {
      task: "posts",
      requestId: randomUUID(),
      expiresAt: Date.now() + 120_000,
      keyword: "react developer",
      limit: 10,
      sinceDays: 7,
      dataUrl: "http://127.0.0.1:43123/task-data",
      dataToken: randomUUID(),
      ...parameters,
    };
    const workflow = vm.runInNewContext(bundle(request), {
      URL,
      AbortSignal,
      fetch: async () => Response.json({}),
    });
    return await workflow(page);
  } finally {
    await context.close();
  }
}

test("opens every cut post and returns the full text with the email", async () => {
  const html = fixture([
    card({
      name: "Asha Recruiter",
      age: "2d",
      before: "Hiring a React developer, remote, full time.",
      after: "Share your CV and portfolio.",
      email: "asha@acme.test",
    }),
    card({
      name: "Bilal Hiring",
      age: "5d",
      before: "Frontend engineer opening in Pune.",
      after: "Apply by mail only.",
      email: "jobs@beta.test",
    }),
  ]);

  const result = await readPosts(html);

  assert.equal(result.status, "ok", JSON.stringify(result));
  assert.equal(result.posts.length, 2);
  const [first, second] = result.posts;
  assert.equal(first.author, "Asha Recruiter");
  assert.equal(first.ageText, "2d");
  assert.equal(first.ageDays, 2);
  assert.match(first.text, /Hiring a React developer/);
  assert.match(first.text, /asha@acme\.test/);
  assert.doesNotMatch(first.text, /…|\.\.\./);
  assert.doesNotMatch(first.text, /^Like/m);
  assert.match(second.text, /jobs@beta\.test/);
  assert.equal(second.ageDays, 5);
});

test("honours the limit and reports truncation", async () => {
  const html = fixture([
    card({
      name: "Asha Recruiter",
      age: "1d",
      before: "Hiring a React developer, remote.",
      after: "Write to us.",
      email: "asha@acme.test",
    }),
    card({
      name: "Bilal Hiring",
      age: "3d",
      before: "Frontend engineer opening.",
      after: "Write to us.",
      email: "jobs@beta.test",
    }),
  ]);

  const result = await readPosts(html, { limit: 1 });

  assert.equal(result.status, "ok", JSON.stringify(result));
  assert.equal(result.posts.length, 1);
  assert.equal(result.truncated, true);
});

test("returns no_posts_read for a page with no post card", async () => {
  const result = await readPosts('<!doctype html><html><head><meta charset="utf-8"></head><body><main><p>No results</p></main></body></html>');
  assert.equal(result.status, "no_posts_read");
  assert.equal(result.posts.length, 0);
});
