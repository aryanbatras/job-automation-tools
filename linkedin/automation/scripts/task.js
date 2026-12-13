#!/usr/bin/env node
// Prepare one short-lived function for the configured Microsoft Playwright MCP.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { createServer } = require('node:http');
const { parseArgs } = require('node:util');

const automation = path.resolve(__dirname, '..');
const root = path.resolve(automation, '..', '..');
const local = path.join(root, 'linkedin', 'content', 'local');
const output = path.join(automation, 'dist', 'tasks');
const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const source = (file) => fs.readFileSync(path.join(automation, file), 'utf8');
const validId = (id) => /^[1-9]\d{0,19}$/.test(id || '');
const validToken = (token) => /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(token || '');
const normalizeLabel = (value) => String(value || '').trim().replace(/\s*\*$/, '').replace(/\s+/g, ' ').toLowerCase();

const actions = {
  search: 'searchJobs',
  goto: 'reviewJob',
  'easy-apply': 'openEasyApply',
  inspect: '(page, request) => jobAction(page, request, "inspect")',
  autofill: 'fillStep',
  fill: 'fillStep',
  advance: 'advanceForm',
  submit: 'submitForm',
  verify: 'verifyJob',
  tracker: 'scanTrackerTab',
  posts: 'readPosts',
};
const applicationTasks = ['easy-apply', 'inspect', 'autofill', 'fill', 'advance', 'submit'];

function preflight() {
  const venv = path.join(root, '.venv', 'bin', 'python');
  try {
    return JSON.parse(execFileSync(fs.existsSync(venv) ? venv : 'python3', [path.join(__dirname, 'profile_store.py'), 'preflight'], {
      cwd: root, encoding: 'utf8', timeout: 5_000, stdio: ['ignore', 'pipe', 'pipe'],
    }));
  } catch (error) {
    try { return JSON.parse(error.stdout); } catch { return { status: 'blocked', checks: { profile: 'preflight_failed' } }; }
  }
}

function confirmedAnswers(profile, preferences, bank) {
  const answers = [];
  const add = (label, value, source) => {
    if (['string', 'number', 'boolean'].includes(typeof value) && String(value).trim() && normalizeLabel(label)) {
      answers.push({ label: normalizeLabel(label), value, source });
    }
  };
  if (profile.onboarding?.confirmed !== true) return answers;
  const name = profile.identity?.legalName?.trim() || '';
  const [first, ...last] = name.split(/\s+/);
  const basic = {
    'first name': first, 'last name': last.join(' '), 'full name': name,
    email: profile.contact?.email, 'email address': profile.contact?.email,
    'phone number': profile.contact?.phone, 'mobile phone number': profile.contact?.phone,
  };
  for (const [label, value] of Object.entries(basic)) add(label, value, 'confirmed_profile');
  if (profile.resume?.confirmed && preferences.answers?.resumeFile) {
    add('resume', path.basename(preferences.answers.resumeFile), 'confirmed_resume');
  }
  for (const entry of bank.entries || []) {
    if (entry.userConfirmed === true && typeof entry.source === 'string' && entry.source.trim() &&
        (!entry.status || entry.status === 'answered')) add(entry.question || entry.label, entry.answer ?? entry.value, 'confirmed_answer_bank');
  }
  const byLabel = new Map();
  for (const answer of answers) {
    if (!byLabel.has(answer.label)) byLabel.set(answer.label, answer);
    else if (String(byLabel.get(answer.label)?.value) !== String(answer.value)) byLabel.set(answer.label, null);
  }
  return [...byLabel.values()].filter(Boolean);
}

function parseRequest(argv) {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: {
    keyword: { type: 'string' }, page: { type: 'string' }, 'job-id': { type: 'string' },
    review: { type: 'string' }, step: { type: 'string' }, field: { type: 'string' }, 'answer-file': { type: 'string' },
    limit: { type: 'string' }, 'since-days': { type: 'string' },
  } });
  const [task] = positionals;
  if (positionals.length !== 1 || !Object.hasOwn(actions, task)) throw new Error('unknown_task');
  const options = {
    search: ['keyword', 'page'], goto: ['job-id'], tracker: [], verify: ['job-id', 'review'],
    'easy-apply': ['job-id', 'review'], inspect: ['job-id', 'review'], autofill: ['job-id', 'review'],
    fill: ['job-id', 'review', 'step', 'field', 'answer-file'],
    advance: ['job-id', 'review', 'step'], submit: ['job-id', 'review', 'step'],
    posts: ['keyword', 'limit', 'since-days'],
  };
  if (Object.keys(values).some((key) => !options[task].includes(key))) throw new Error('unexpected_option');
  const jobId = values['job-id'];
  const review = values.review;
  const step = values.step;
  const field = Number(values.field);
  const keyword = values.keyword?.trim();
  const pageNumber = Number(values.page ?? 1);
  const limit = Number(values.limit ?? 80);
  const sinceDays = Number(values['since-days'] ?? 7);
  if (task === 'search' && (!keyword || keyword.length > 200 || !Number.isSafeInteger(pageNumber) || pageNumber < 1 || pageNumber > 100)) throw new Error('invalid_search');
  if (task === 'posts' && (!keyword || keyword.length > 200 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100 ||
      !Number.isSafeInteger(sinceDays) || sinceDays < 0 || sinceDays > 365)) throw new Error('invalid_posts');
  if (!['search', 'tracker', 'posts'].includes(task) && !validId(jobId)) throw new Error('numeric_job_id_required');
  if ((applicationTasks.includes(task) || review !== undefined) && !validToken(review)) throw new Error('valid_review_token_required');
  if (['fill', 'advance', 'submit'].includes(task) && !validToken(step)) throw new Error('valid_step_token_required');
  if (task === 'fill' && (!Number.isSafeInteger(field) || field < 1 || !values['answer-file'])) throw new Error('field_and_answer_file_required');
  return {
    task, jobId, review, step, keyword, pageNumber,
    field: task === 'fill' ? field : undefined,
    answerFile: values['answer-file'],
    limit: task === 'posts' ? limit : undefined,
    sinceDays: task === 'posts' ? sinceDays : undefined,
  };
}

function bundle(request) {
  const readOnlySearch = request.task === 'search';
  const readOnlyPosts = request.task === 'posts';
  const trackers = ['verify', 'tracker'].includes(request.task);
  const form = ['inspect', 'autofill', 'fill', 'advance', 'submit'].includes(request.task);
  const parts = [source('browser/task-runtime.js')];
  if (readOnlySearch) parts.push(source('02-search.js'), source('03-collect.js'), source('browser/task-search.js'));
  if (readOnlyPosts) parts.push(source('browser/task-posts.js'));
  if (trackers) parts.push(`const verifyTracker = (${source('verify-tracker.js')});`);
  if (!['search', 'tracker', 'posts'].includes(request.task)) {
    const formSource = form ? source('browser/task-form.js').split('module.exports')[0].trim() : 'null';
    parts.push(source('browser/task-job.js').replace('/* TASK_FORM_RUNTIME */ null', () => formSource));
  }
  if (!readOnlySearch && !readOnlyPosts) parts.push(source('browser/task-actions.js'));
  return `// Generated by linkedin/automation/scripts/task.js.\nasync (page) => {\n${parts.join('\n')}\nreturn runTask(page, ${JSON.stringify(request)}, ${actions[request.task]});\n}\n`;
}

function writeTask(parameters, publish, transport = {}) {
  const { task } = parameters;
  const requestId = randomUUID();
  const expiresAt = Date.now() + (transport.dataUrl ? 90_000 : 5 * 60_000);
  const request = { ...parameters, requestId, expiresAt, ...transport };
  fs.mkdirSync(output, { recursive: true, mode: 0o700 });
  // Unique, expiring filenames prevent a later call from running an old request.
  for (const file of fs.readdirSync(output)) {
    if (!/^[a-z-]+-[a-f\d-]{36}\.js$/.test(file)) continue;
    const artifact = path.join(output, file);
    if (Date.now() - fs.lstatSync(artifact).mtimeMs > 10 * 60_000) fs.unlinkSync(artifact);
  }
  const filename = path.join(output, `${task}-${requestId}.js`);
  fs.writeFileSync(filename, bundle(request), { mode: 0o600, flag: 'wx' });
  publish({ status: 'ready', task, filename: path.relative(root, filename), requestId, expiresAt });
}

// The MCP echoes the source it runs. Serve only this task's data in memory,
// once, to the local MCP server; never expose it to a browser origin.
function serveTaskData(data, ready) {
  const dataToken = randomUUID() + randomUUID();
  const body = JSON.stringify(data);
  return new Promise((resolve, reject) => {
    let consumed = false;
    const server = createServer({ requestTimeout: 5_000, headersTimeout: 5_000 }, (request, response) => {
      response.setHeader('Connection', 'close');
      if (consumed || request.method !== 'GET' || request.url !== '/task-data' ||
          request.headers.host !== `127.0.0.1:${server.address()?.port}` ||
          request.headers.origin || request.headers['sec-fetch-site'] ||
          request.headers.authorization !== `Bearer ${dataToken}`) {
        response.writeHead(404).end();
        return;
      }
      consumed = true;
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      response.end(body, () => server.close());
    });
    const timer = setTimeout(() => { server.close(); server.closeAllConnections(); }, 90_000).unref();
    server.once('close', () => { clearTimeout(timer); resolve(); });
    server.once('error', (error) => { clearTimeout(timer); reject(error); });
    server.listen(0, '127.0.0.1', () => {
      try {
        ready({ dataUrl: `http://127.0.0.1:${server.address().port}/task-data`, dataToken });
      } catch (error) {
        reject(error);
        server.close();
      }
    });
  });
}

async function prepare(argv, publish) {
  const { answerFile, ...parameters } = parseRequest(argv);
  const { task } = parameters;
  if (applicationTasks.includes(task)) {
    const gate = preflight();
    if (gate.status !== 'ready') return publish({ status: 'blocked', reason: 'preflight_failed', checks: gate.checks });
  }
  let data;
  if (task === 'search') {
    data = json(path.join(local, 'preferences.json')).search || {};
    if (parameters.pageNumber > (data.maxPages || 1)) throw new Error('page_exceeds_preferences');
  } else if (task === 'autofill') {
    data = confirmedAnswers(json(path.join(local, 'profile.json')), json(path.join(local, 'preferences.json')), json(path.join(local, 'answer-bank.json')));
  } else if (task === 'fill') {
    const file = fs.realpathSync(path.resolve(root, answerFile));
    if (!file.startsWith(`${fs.realpathSync(local)}${path.sep}`) || path.extname(file) !== '.json') throw new Error('answer_file_outside_local_store');
    const entry = json(file);
    if (entry.confirmed !== true || typeof entry.label !== 'string' || !normalizeLabel(entry.label) ||
        typeof entry.source !== 'string' || !entry.source.trim() ||
        !['string', 'number', 'boolean'].includes(typeof entry.value) || !String(entry.value).trim()) throw new Error('confirmed_answer_and_source_required');
    data = { label: normalizeLabel(entry.label), value: entry.value };
  }

  if (task === 'posts') {
    data = json(path.join(local, 'preferences.json')).search || {};
  }

  if (data !== undefined) return serveTaskData(data, (transport) => writeTask(parameters, publish, transport));
  writeTask(parameters, publish);
}

if (require.main === module) {
  prepare(process.argv.slice(2), (result) => {
    console.log(JSON.stringify(result));
    if (result.status !== 'ready') process.exitCode = 2;
  }).catch((error) => {
    const safe = /^[a-z_]+$/.test(error.message) ? error.message : 'invalid_arguments_or_unavailable_data';
    console.log(JSON.stringify({ status: 'blocked', reason: safe }));
    process.exitCode = 2;
  });
}

module.exports = { bundle, confirmedAnswers, parseRequest, serveTaskData };
