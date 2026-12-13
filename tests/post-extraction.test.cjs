const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const { buildMarkdown, classifyPost, extractEmails, extractRoles } = require('../linkedin/automation/scripts/extract-post-emails.js');
const { parseAgeDays, postSearchUrl } = require('../linkedin/automation/browser/task-posts.js');

const post = (overrides = {}) => ({
  id: '5000000000000000001',
  url: 'https://www.linkedin.com/feed/update/urn:li:activity:5000000000000000001/',
  author: 'Acme Talent',
  ageText: '2d',
  ageDays: 2,
  text: 'Hiring a React developer. Remote. Send your resume to Priya@Acme.IO',
  ...overrides,
});

test('reads plain, mixed-case, and at/dot emails once', () => {
  assert.deepEqual(extractEmails('Mail Priya@Acme.IO or jobs (at) acme (dot) io'), ['priya@acme.io', 'jobs@acme.io']);
  assert.deepEqual(extractEmails('Priya@Acme.IO and priya@acme.io'), ['priya@acme.io']);
  assert.deepEqual(extractEmails('noreply@acme.io example@example.com'), []);
});

test('reads roles from the table and an explicit role line', () => {
  assert.deepEqual(extractRoles('We need a React frontend engineer, remote.'), ['React', 'Frontend', 'Remote']);
  assert.ok(extractRoles('Role: Senior Backend Engineer\nPython and Node').includes('Senior Backend Engineer'));
});

test('drops expired, excluded, and email-less posts with a reason', () => {
  const [old] = classifyPost(post({ ageDays: 30 }), { sinceDays: 7 });
  assert.equal(old.verdict, 'drop');
  assert.ok(old.reasons.includes('older than 7 days'));
  const [excluded] = classifyPost(post({ text: 'Hiring a senior React developer. jobs@acme.io' }), {});
  assert.ok(excluded.reasons.some((reason) => reason.includes('senior')));
  const [none] = classifyPost(post({ text: 'Hiring a React developer, apply on site.' }), {});
  assert.deepEqual(none.reasons, ['no email']);
  const [kept] = classifyPost(post(), {});
  assert.equal(kept.verdict, 'keep');
  assert.equal(kept.email, 'priya@acme.io');
  assert.ok(kept.roles.includes('React'));
});

test('writes one section per post with a header block', () => {
  const markdown = buildMarkdown({
    keyword: 'react developer',
    posts: [post(), post({ author: 'Second', text: 'Node role, second@acme.io' })],
    limit: 80,
    sinceDays: 7,
    readAt: '2026-12-12T10:00:00.000Z',
  });
  assert.match(markdown, /^# LinkedIn posts: react developer/);
  assert.match(markdown, /- Posts: 2/);
  assert.equal((markdown.match(/^## /gm) || []).length, 2);
});

test('parses LinkedIn ages and builds the posts search url', () => {
  assert.equal(parseAgeDays('3d'), 3);
  assert.equal(parseAgeDays('2w'), 14);
  assert.equal(parseAgeDays('5mo'), 150);
  assert.equal(parseAgeDays('6m'), 0);
  assert.equal(parseAgeDays('just now'), 0);
  const url = new URL(postSearchUrl({ keyword: 'react developer', sinceDays: 7 }));
  assert.equal(url.pathname, '/search/results/content/');
  assert.equal(url.searchParams.get('keywords'), 'react developer');
  assert.equal(url.searchParams.get('sortBy'), '"date_posted"');
  assert.equal(url.searchParams.get('datePosted'), '"past-week"');
});

test('the posts task bundles without the application code', () => {
  const { bundle } = require('../linkedin/automation/scripts/task.js');
  const source = bundle({ task: 'posts', keyword: 'react developer', limit: 10, sinceDays: 7 });
  assert.match(source, /readPosts/);
  assert.doesNotMatch(source, /openEasyApply/);
  assert.doesNotMatch(source, /submitForm/);
});
