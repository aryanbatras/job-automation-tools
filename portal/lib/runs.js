'use strict';

// Every run is a JSON journal on disk: state transitions, results, and the
// exact error plus the remediation that unblocks it. The portal can restart
// at any time and still show what happened.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { dataDir } = require('./paths');
const { writeTextAtomic, StoreError } = require('./json-files');

const RUN_ID = /^run-[a-z0-9]{1,12}-[a-f0-9]{8}$/;
const MAX_EVENTS = 300;
const MAX_RESULTS = 400;

const dir = () => path.join(dataDir(), 'runs');

const runFile = (id) => {
  if (!RUN_ID.test(String(id || ''))) throw new StoreError(400, 'invalid_run_id');
  return path.join(dir(), `${id}.json`);
};

const initialCounts = () => ({
  searches: 0,
  candidates: 0,
  attempted: 0,
  submitted: 0,
  unverified: 0,
  skipped: 0,
  failed: 0,
  cycles: 0,
});

const create = ({ engine, executor, config = {}, authorized = false }) => {
  if (!['pipeline', 'agent'].includes(engine)) throw new StoreError(400, 'invalid_engine');
  const now = new Date().toISOString();
  const id = `run-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`;
  const run = {
    id,
    engine,
    executor,
    status: engine === 'agent' ? 'awaiting_agent' : 'running',
    authorized: Boolean(authorized),
    config,
    cursor: { keywordIndex: 0, pageIndex: 0 },
    pending: null,
    current: null,
    counts: initialCounts(),
    results: [],
    events: [],
    error: null,
    createdAt: now,
    startedAt: now,
    updatedAt: now,
    endedAt: null,
  };
  write(run);
  return run;
};

const write = (run) => {
  run.updatedAt = new Date().toISOString();
  fs.mkdirSync(dir(), { recursive: true, mode: 0o700 });
  writeTextAtomic(runFile(run.id), `${JSON.stringify(run, null, 2)}\n`);
  return run;
};

const exists = (id) => {
  try {
    return fs.existsSync(runFile(id));
  } catch {
    return false;
  }
};

const get = (id) => {
  let text;
  try {
    text = fs.readFileSync(runFile(id), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') throw new StoreError(404, 'run_not_found');
    if (error instanceof StoreError) throw error;
    throw new StoreError(500, 'run_unreadable');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new StoreError(422, 'run_invalid');
  }
};

const list = ({ limit = 40 } = {}) => {
  let names = [];
  try {
    names = fs.readdirSync(dir()).filter((name) => RUN_ID.test(name.replace(/\.json$/, '')) && name.endsWith('.json'));
  } catch {
    return [];
  }
  const runs = [];
  for (const name of names) {
    try {
      runs.push(JSON.parse(fs.readFileSync(path.join(dir(), name), 'utf8')));
    } catch {
      // Ignore a half-written journal rather than failing the whole list.
    }
  }
  return runs
    .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)))
    .slice(0, limit)
    .map((run) => ({ ...run, events: run.events.slice(-60), results: run.results.slice(-60) }));
};

const update = (id, patch) => {
  const run = get(id);
  const changes = typeof patch === 'function' ? patch(run) : patch;
  const next = { ...run, ...(changes || {}) };
  return write(next);
};

const addEvent = (run, { level = 'info', type = 'note', message = '', meta = undefined }) => {
  const event = {
    at: new Date().toISOString(),
    level,
    type,
    message: String(message).slice(0, 500),
    ...(meta === undefined ? {} : { meta }),
  };
  run.events = [...run.events, event].slice(-MAX_EVENTS);
  return run;
};

const addResult = (run, record) => {
  run.results = [...run.results, record].slice(-MAX_RESULTS);
  return run;
};

const finish = (id, status, patch = {}) => {
  const run = get(id);
  const terminal = ['completed', 'stopped', 'failed'];
  const next = {
    ...run,
    ...patch,
    status,
    endedAt: terminal.includes(status) ? new Date().toISOString() : run.endedAt,
    pending: ['completed', 'stopped', 'failed'].includes(status) ? null : run.pending,
  };
  return write(next);
};

const active = () =>
  list({ limit: 200 }).filter((run) =>
    ['running', 'waiting_for_mcp', 'awaiting_agent', 'paused'].includes(run.status),
  );

const remove = (id) => {
  fs.rmSync(runFile(id), { force: true });
  return { removed: id };
};

module.exports = {
  RUN_ID,
  dir,
  create,
  get,
  list,
  update,
  addEvent,
  addResult,
  finish,
  active,
  exists,
  remove,
  write,
  initialCounts,
};
