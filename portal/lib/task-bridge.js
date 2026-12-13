'use strict';

// Prepares exactly the same guarded task files the OpenCode workflow uses.
// The portal never builds browser code itself: it calls the reviewed
// linkedin/automation/scripts/task.js entry point and reads the result.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { root, taskScript } = require('./paths');

const TASK_IDS = new Set([
  'search',
  'goto',
  'easy-apply',
  'inspect',
  'autofill',
  'fill',
  'advance',
  'submit',
  'verify',
  'tracker',
]);

const shellQuote = (value) => {
  const text = String(value);
  return /^[\w@%+=:,./-]+$/.test(text) ? text : `"${text.replace(/(["\\$`])/g, '\\$1')}"`;
};

const argsFor = (task, params = {}) => {
  if (!TASK_IDS.has(task)) throw new Error('unknown_task');
  const args = [task];
  const add = (flag, value) => {
    if (value === undefined || value === null || value === '') return;
    args.push(flag, String(value));
  };
  if (task === 'search') {
    add('--keyword', params.keyword);
    add('--page', params.page);
  } else if (task === 'tracker') {
    // No arguments.
  } else {
    add('--job-id', params.jobId);
    if (task === 'verify') {
      add('--review', params.review);
    } else if (['easy-apply', 'inspect', 'autofill'].includes(task)) {
      add('--review', params.review);
    } else if (task === 'fill') {
      add('--review', params.review);
      add('--step', params.step);
      add('--field', params.field);
      add('--answer-file', params.answerFile);
    } else if (['advance', 'submit'].includes(task)) {
      add('--review', params.review);
      add('--step', params.step);
    }
  }
  return args;
};

const commandFor = (task, params = {}) =>
  ['npm', 'run', '--silent', 'linkedin', '--', ...argsFor(task, params)].map(shellQuote).join(' ');

const prepare = (task, params = {}, { timeoutMs = 20_000 } = {}) =>
  new Promise((resolve) => {
    let args;
    try {
      args = argsFor(task, params);
    } catch (error) {
      resolve({ ok: false, status: 'blocked', reason: error.message });
      return;
    }
    const child = spawn(process.execPath, [taskScript, ...args], {
      cwd: root,
      env: { ...process.env, NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      finish({ ok: false, status: 'blocked', reason: 'task_prepare_timeout' });
    }, timeoutMs);
    timer.unref?.();
    child.stdout.on('data', (chunk) => {
      stdout = (stdout + chunk.toString('utf8')).slice(-64 * 1024);
    });
    child.stderr.on('data', (chunk) => {
      stderr = (stderr + chunk.toString('utf8')).slice(-8 * 1024);
    });
    child.on('error', (error) => {
      finish({ ok: false, status: 'blocked', reason: 'task_prepare_failed', detail: error.code });
    });
    child.on('close', () => {
      const lines = stdout.split('\n').map((line) => line.trim()).filter(Boolean);
      let payload = null;
      for (let index = lines.length - 1; index >= 0; index -= 1) {
        try {
          payload = JSON.parse(lines[index]);
          break;
        } catch {
          // The entry point only prints one JSON line; skip anything else.
        }
      }
      if (!payload) {
        finish({ ok: false, status: 'blocked', reason: 'task_prepare_unreadable' });
        return;
      }
      if (payload.status !== 'ready') {
        finish({ ok: false, ...payload, ok: false });
        return;
      }
      const filename = String(payload.filename || '');
      const absolute = path.resolve(root, filename);
      if (!absolute.startsWith(`${path.resolve(root, 'linkedin', 'automation', 'dist', 'tasks')}${path.sep}`)) {
        finish({ ok: false, status: 'blocked', reason: 'task_path_rejected' });
        return;
      }
      let code = '';
      try {
        code = fs.readFileSync(absolute, 'utf8');
      } catch {
        finish({ ok: false, status: 'blocked', reason: 'task_file_missing' });
        return;
      }
      finish({
        ok: true,
        status: 'ready',
        task,
        filename: path.relative(root, absolute),
        absolute,
        requestId: payload.requestId,
        expiresAt: payload.expiresAt,
        command: commandFor(task, params),
        code,
      });
    });
  });

module.exports = { TASK_IDS, argsFor, commandFor, prepare };
