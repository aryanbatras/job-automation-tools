#!/usr/bin/env node
// Deterministic extraction of emails and roles from LinkedIn posts.
// No model call: the same rules run on every post.
//
// CLI: node linkedin/automation/scripts/extract-post-emails.js posts.json [--since-days 7]
// Input: an array of posts, or { posts: [...] } or { keyword, posts: [...] }.
// Output: JSON rows on stdout, one row per email.
const fs = require('node:fs');

const MAX_TEXT = 4000;
const BLOCKED_EMAIL =
  /^(?:no-?reply|donotreply|notifications?|support|admin|info|hello|contact)@|@(?:example|test|domain|yourdomain|company|email)\.[a-z]{2,}$|@(?:linkedin|licdn)\.com$/i;

const ROLE_TABLE = [
  ['react', 'React'],
  ['frontend', 'Frontend'],
  ['front-end', 'Frontend'],
  ['front end', 'Frontend'],
  ['full stack', 'Full stack'],
  ['fullstack', 'Full stack'],
  ['full-stack', 'Full stack'],
  ['node', 'Node'],
  ['node.js', 'Node'],
  ['backend', 'Backend'],
  ['back-end', 'Backend'],
  ['python', 'Python'],
  ['java', 'Java'],
  ['javascript', 'JavaScript'],
  ['typescript', 'TypeScript'],
  ['android', 'Android'],
  ['flutter', 'Flutter'],
  ['devops', 'DevOps'],
  ['data engineer', 'Data'],
  ['machine learning', 'AI/ML'],
  ['ai engineer', 'AI/ML'],
  ['llm', 'AI/ML'],
  ['remote', 'Remote'],
];

const DEFAULT_EXCLUDE = ['senior', 'staff', 'principal', '5+ years', '8+ years', 'onsite', 'on-site', 'unpaid', 'commission only'];

/** Plain addresses and the "name [at] domain [dot] com" form. */
function extractEmails(text) {
  const normalized = String(text ?? '')
    .replace(/mailto:([^"'\s>]+)/gi, '$1')
    .replace(/\s*[[(]\s*at\s*[\])]\s*/gi, '@')
    .replace(/\s*[[(]\s*dot\s*[\])]\s*/gi, '.')
    .replace(/\s+at\s+([A-Za-z0-9-]+)\s+dot\s+([A-Za-z]{2,})/gi, '@$1.$2')
    .replace(/%40/gi, '@');
  const found = new Set();
  for (const match of normalized.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
    const email = match[0].replace(/[.,;:)\]]+$/, '').toLowerCase();
    if (email.length > 254 || BLOCKED_EMAIL.test(email)) continue;
    found.add(email);
  }
  return [...found];
}

function extractRoles(text, keywords = []) {
  const value = String(text ?? '');
  const lower = value.toLowerCase();
  const roles = [];
  for (const [term, label] of ROLE_TABLE) {
    if (lower.includes(term) && !roles.includes(label)) roles.push(label);
  }
  for (const keyword of keywords) {
    const term = String(keyword ?? '').trim().toLowerCase();
    if (!term || !lower.includes(term)) continue;
    const label = term.replace(/\b\w/g, (letter) => letter.toUpperCase());
    if (!roles.includes(label)) roles.push(label);
  }
  const explicit = value.match(/^\s*(?:role|hiring|position)\s*[:\-]\s*(.+)$/im)?.[1];
  if (explicit) {
    const role = explicit.replace(/\s+/g, ' ').replace(/[.;,]+$/, '').trim().slice(0, 90);
    if (role) roles.unshift(role);
  }
  return [...new Set(roles)].slice(0, 8);
}

function postId(post) {
  return String(post?.id ?? '') || (String(post?.url ?? '').match(/activity-?(\d{8,25})/) || [])[1] || '';
}

/** One post to zero or more email rows, with the reason for every drop. */
function classifyPost(post, options = {}) {
  const sinceDays = Number.isFinite(Number(options.sinceDays)) ? Number(options.sinceDays) : 7;
  const excludeWords = (Array.isArray(options.excludeWords) && options.excludeWords.length
    ? options.excludeWords
    : DEFAULT_EXCLUDE
  ).map((word) => String(word).toLowerCase().trim()).filter(Boolean);
  const ageDays = Number.isFinite(Number(post?.ageDays)) ? Number(post.ageDays) : null;
  const emails = extractEmails(post?.text);
  const roles = extractRoles(post?.text, options.keywords);
  const lower = String(post?.text ?? '').toLowerCase();
  const base = {
    postUrl: String(post?.url ?? ''),
    author: String(post?.author ?? '').slice(0, 120),
    ageDays,
    roles,
    keyword: String(options.keyword ?? post?.keyword ?? ''),
  };

  const drops = [];
  if (ageDays !== null && ageDays > sinceDays) drops.push(`older than ${sinceDays} days`);
  for (const word of excludeWords) {
    if (lower.includes(word)) drops.push(`excluded word: ${word}`);
  }
  if (emails.length === 0) drops.push('no email');

  if (drops.length > 0) {
    return [{ ...base, email: '', verdict: 'drop', reasons: drops }];
  }
  return emails.map((email) => ({ ...base, email, verdict: 'keep', reasons: [] }));
}

/** Stable markdown for the saved post dump. */
function buildMarkdown({ keyword, posts, sinceDays, limit, readAt }) {
  const when = readAt || new Date().toISOString();
  const lines = [
    `# LinkedIn posts: ${keyword}`,
    '',
    `- Keyword: ${keyword}`,
    `- Read at: ${when}`,
    `- Limit: ${limit}`,
    `- Since: ${sinceDays} days`,
    `- Posts: ${posts.length}`,
    '',
  ];
  posts.forEach((post, index) => {
    lines.push(
      `## ${index + 1}. ${post.author || 'Unknown author'}`,
      '',
      `- URL: ${post.url}`,
      `- Age: ${post.ageText || (post.ageDays ?? '?') + ' days'}`,
      '',
      String(post.text ?? '').slice(0, MAX_TEXT),
      '',
    );
  });
  return lines.join('\n');
}

function parseArgs(argv) {
  const args = [...argv];
  const file = args.shift();
  if (!file) throw new Error('posts_file_required');
  let sinceDays = 7;
  const at = args.indexOf('--since-days');
  if (at >= 0) sinceDays = Number(args[at + 1]);
  return { file, sinceDays: Number.isFinite(sinceDays) ? sinceDays : 7 };
}

if (require.main === module) {
  try {
    const { file, sinceDays } = parseArgs(process.argv.slice(2));
    const input = JSON.parse(fs.readFileSync(file, 'utf8'));
    const posts = Array.isArray(input) ? input : Array.isArray(input.posts) ? input.posts : [];
    const keyword = Array.isArray(input) ? '' : String(input.keyword ?? '');
    const rows = posts.flatMap((post) => classifyPost(post, { keyword, sinceDays }));
    console.log(JSON.stringify({ keyword, sinceDays, posts: posts.length, rows }, null, 2));
  } catch (error) {
    console.log(JSON.stringify({ error: /^[a-z_]+$/.test(error.message) ? error.message : 'extract_failed' }));
    process.exitCode = 2;
  }
}

module.exports = { buildMarkdown, classifyPost, extractEmails, extractRoles, postId };
