'use strict';

// Personal job tracker. Entries live in one JSON file so the owner can read,
// diff, back up, or hand the file to another tool without a database.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { dataDir } = require('./paths');
const { read, writeTextAtomic, StoreError } = require('./json-files');

const STATUSES = ['saved', 'applied', 'screening', 'interview', 'offer', 'rejected', 'withdrawn', 'ghosted', 'archived'];
const REMOTE = ['remote', 'hybrid', 'onsite', 'unknown'];
const SOURCES = ['linkedin', 'wellfound', 'ashby', 'company', 'referral', 'whatsapp', 'other'];
const PRIORITIES = ['low', 'medium', 'high'];

const file = () => path.join(dataDir(), 'tracker.json');

const text = (value, max) => String(value == null ? '' : value).replace(/\r\n/g, '\n').trim().slice(0, max);

const dateOnly = (value) => {
  const raw = text(value, 40);
  if (!raw) return '';
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '';
  const date = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

const isoOrEmpty = (value) => {
  const raw = text(value, 40);
  if (!raw) return '';
  const stamped = Date.parse(raw);
  return Number.isFinite(stamped) ? new Date(stamped).toISOString() : '';
};

const url = (value) => {
  const raw = text(value, 600);
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.toString() : '';
  } catch {
    return '';
  }
};

const stack = (value) => {
  if (Array.isArray(value)) {
    return [...new Set(value.map((item) => text(item, 60)).filter(Boolean))].slice(0, 40);
  }
  return [...new Set(String(value || '').split(/[,;]/).map((item) => text(item, 60)).filter(Boolean))].slice(0, 40);
};

const empty = () => ({ version: 1, updatedAt: null, entries: [] });

const load = () => {
  try {
    const value = read('tracker');
    if (!value || !Array.isArray(value.entries)) return empty();
    return { version: 1, updatedAt: value.updatedAt || null, entries: value.entries };
  } catch (error) {
    if (error instanceof StoreError && error.status === 404) return empty();
    throw error;
  }
};

const persist = (store) => {
  const payload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    entries: store.entries,
  };
  writeTextAtomic(file(), `${JSON.stringify(payload, null, 2)}\n`);
  return payload;
};

const validate = (input, partial = false) => {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return ['$'];
  if (!partial || input.company !== undefined) {
    if (!text(input.company, 200)) errors.push('company');
  }
  if (!partial || input.role !== undefined) {
    if (!text(input.role, 300)) errors.push('role');
  }
  if (input.status !== undefined && !STATUSES.includes(input.status)) errors.push('status');
  if (input.remote !== undefined && !REMOTE.includes(input.remote)) errors.push('remote');
  if (input.source !== undefined && !SOURCES.includes(input.source)) errors.push('source');
  if (input.priority !== undefined && !PRIORITIES.includes(input.priority)) errors.push('priority');
  if (input.url !== undefined && text(input.url, 600) && !url(input.url)) errors.push('url');
  if (input.followUpDate !== undefined && text(input.followUpDate, 40) && !dateOnly(input.followUpDate)) {
    errors.push('followUpDate');
  }
  if (input.postedAt !== undefined && text(input.postedAt, 40) && !dateOnly(input.postedAt)) errors.push('postedAt');
  if (input.appliedAt !== undefined && text(input.appliedAt, 40) && !isoOrEmpty(input.appliedAt)) errors.push('appliedAt');
  return errors;
};

const shape = (input, existing = null) => {
  const now = new Date().toISOString();
  return {
    id: existing?.id || `job-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`,
    company: text(input.company ?? existing?.company, 200),
    role: text(input.role ?? existing?.role, 300),
    location: text(input.location ?? existing?.location, 200),
    remote: REMOTE.includes(input.remote) ? input.remote : existing?.remote || 'unknown',
    source: SOURCES.includes(input.source) ? input.source : existing?.source || 'other',
    sourceJobId: text(input.sourceJobId ?? existing?.sourceJobId, 40),
    url: url(input.url ?? existing?.url),
    compensation: text(input.compensation ?? existing?.compensation, 120),
    postedAt: input.postedAt !== undefined ? dateOnly(input.postedAt) : existing?.postedAt || '',
    status: STATUSES.includes(input.status) ? input.status : existing?.status || 'saved',
    appliedAt: input.appliedAt !== undefined ? isoOrEmpty(input.appliedAt) : existing?.appliedAt || '',
    followUpDate: input.followUpDate !== undefined ? dateOnly(input.followUpDate) : existing?.followUpDate || '',
    nextAction: text(input.nextAction ?? existing?.nextAction, 300),
    requirements: text(input.requirements ?? existing?.requirements, 4000),
    techStack: input.techStack !== undefined ? stack(input.techStack) : existing?.techStack || [],
    interviewRound: text(input.interviewRound ?? existing?.interviewRound, 200),
    priority: PRIORITIES.includes(input.priority) ? input.priority : existing?.priority || 'medium',
    notes: text(input.notes ?? existing?.notes, 8000),
    rejectionReason: text(input.rejectionReason ?? existing?.rejectionReason, 2000),
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
};

const create = (input) => {
  const errors = validate(input, false);
  if (errors.length) throw new StoreError(422, 'invalid_tracker_entry', { errors });
  const store = load();
  const entry = shape(input);
  const duplicate = store.entries.find(
    (item) =>
      (entry.sourceJobId && item.sourceJobId === entry.sourceJobId) ||
      (!entry.sourceJobId &&
        item.company.toLowerCase() === entry.company.toLowerCase() &&
        item.role.toLowerCase() === entry.role.toLowerCase()),
  );
  if (duplicate) {
    const merged = { ...duplicate, ...Object.fromEntries(Object.entries(entry).filter(([, value]) => value !== '' && !(Array.isArray(value) && value.length === 0))), id: duplicate.id, createdAt: duplicate.createdAt };
    store.entries = store.entries.map((item) => (item.id === duplicate.id ? merged : item));
    persist(store);
    return { entry: merged, created: false };
  }
  store.entries = [entry, ...store.entries];
  persist(store);
  return { entry, created: true };
};

const update = (id, input) => {
  const store = load();
  const existing = store.entries.find((item) => item.id === id);
  if (!existing) throw new StoreError(404, 'tracker_entry_not_found');
  const errors = validate(input, true);
  if (errors.length) throw new StoreError(422, 'invalid_tracker_entry', { errors });
  const next = shape(input, existing);
  store.entries = store.entries.map((item) => (item.id === id ? next : item));
  persist(store);
  return next;
};

const remove = (id) => {
  const store = load();
  const exists = store.entries.some((item) => item.id === id);
  if (!exists) throw new StoreError(404, 'tracker_entry_not_found');
  store.entries = store.entries.filter((item) => item.id !== id);
  persist(store);
  return { removed: id };
};

const list = ({ status = '', query = '', source = '' } = {}) => {
  const needle = String(query || '').trim().toLowerCase();
  const entries = load().entries.filter((entry) => {
    if (status && entry.status !== status) return false;
    if (source && entry.source !== source) return false;
    if (!needle) return true;
    return [entry.company, entry.role, entry.location, entry.techStack.join(' '), entry.notes]
      .join(' ')
      .toLowerCase()
      .includes(needle);
  });
  const rank = { high: 0, medium: 1, low: 2 };
  return entries.sort((left, right) => {
    const followLeft = left.followUpDate || '9999-99-99';
    const followRight = right.followUpDate || '9999-99-99';
    if (followLeft !== followRight) return followLeft.localeCompare(followRight);
    return rank[left.priority] - rank[right.priority] || String(right.updatedAt).localeCompare(String(left.updatedAt));
  });
};

const sync = (records) => {
  const store = load();
  const outcome = { created: 0, updated: 0, skipped: 0, entries: [] };
  for (const record of records) {
    if (!['submitted', 'already_applied'].includes(record.result)) {
      outcome.skipped += 1;
      continue;
    }
    if (!record.id || !/^[1-9]\d{0,19}$/.test(String(record.id))) {
      outcome.skipped += 1;
      continue;
    }
    const existing = store.entries.find((entry) => entry.sourceJobId === String(record.id));
    if (existing) {
      const next = {
        ...existing,
        company: existing.company || record.company,
        role: existing.role || record.job,
        location: existing.location || record.location,
        url: existing.url || record.url,
        updatedAt: new Date().toISOString(),
      };
      store.entries = store.entries.map((entry) => (entry.id === existing.id ? next : entry));
      outcome.updated += 1;
      outcome.entries.push(next);
      continue;
    }
    const entry = shape({
      company: record.company || 'Unknown company',
      role: record.job || 'Unknown role',
      location: record.location,
      remote: /remote/i.test(record.location || '') ? 'remote' : 'unknown',
      source: 'linkedin',
      sourceJobId: String(record.id),
      url: record.url,
      status: 'applied',
      appliedAt: record.when || new Date().toISOString(),
      priority: 'medium',
      notes: record.result === 'already_applied' ? 'Already applied when the automation reached it.' : 'Submitted through the automation pipeline.',
    });
    store.entries = [entry, ...store.entries];
    outcome.created += 1;
    outcome.entries.push(entry);
  }
  if (outcome.created || outcome.updated) persist(store);
  return outcome;
};

const summary = (entries = list()) => {
  const byStatus = Object.fromEntries(STATUSES.map((status) => [status, 0]));
  for (const entry of entries) byStatus[entry.status] = (byStatus[entry.status] || 0) + 1;
  const today = new Date().toISOString().slice(0, 10);
  const week = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  return {
    total: entries.length,
    byStatus,
    dueSoon: entries
      .filter((entry) => entry.followUpDate && entry.followUpDate <= week && !['rejected', 'withdrawn', 'archived', 'offer'].includes(entry.status))
      .slice(0, 12),
    overdue: entries.filter((entry) => entry.followUpDate && entry.followUpDate < today && !['rejected', 'withdrawn', 'archived', 'offer'].includes(entry.status)).length,
    active: entries.filter((entry) => !['rejected', 'withdrawn', 'archived'].includes(entry.status)).length,
  };
};

const mdCell = (value) => String(value == null ? '' : value).replace(/\|/g, '/').replace(/\n+/g, ' ').trim();

const toMarkdown = (entries = list()) => {
  const generated = new Date().toISOString();
  const counts = summary(entries).byStatus;
  const lines = [
    '---',
    'title: Job Application Tracker',
    `generated: ${generated}`,
    `entries: ${entries.length}`,
    'format: job-tracker/v1',
    '---',
    '',
    '# Job Application Tracker',
    '',
    `Generated ${generated}. Status counts: ${Object.entries(counts)
      .filter(([, count]) => count > 0)
      .map(([status, count]) => `${status} ${count}`)
      .join(', ') || 'none'}.`,
    '',
    '## Overview',
    '',
    '| Company | Role | Location | Mode | Status | Priority | Applied | Follow-up | Source | Link |',
    '|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const entry of entries) {
    lines.push(
      `| ${mdCell(entry.company)} | ${mdCell(entry.role)} | ${mdCell(entry.location)} | ${entry.remote} | ${entry.status} | ${entry.priority} | ${mdCell(entry.appliedAt.slice(0, 10))} | ${mdCell(entry.followUpDate)} | ${entry.source} | ${entry.url || ''} |`,
    );
  }
  if (entries.length === 0) lines.push('| _No entries yet_ |  |  |  |  |  |  |  |  |  |');
  lines.push('', '## Details', '');
  for (const entry of entries) {
    lines.push(`### ${entry.company} — ${entry.role}`, '');
    lines.push(`- Status: ${entry.status}`);
    lines.push(`- Priority: ${entry.priority}`);
    lines.push(`- Location: ${entry.location || '—'} (${entry.remote})`);
    lines.push(`- Source: ${entry.source}${entry.sourceJobId ? ` (${entry.sourceJobId})` : ''}`);
    if (entry.url) lines.push(`- Link: ${entry.url}`);
    if (entry.postedAt) lines.push(`- Posted: ${entry.postedAt}`);
    if (entry.appliedAt) lines.push(`- Applied: ${entry.appliedAt}`);
    if (entry.followUpDate) lines.push(`- Follow-up: ${entry.followUpDate}`);
    if (entry.compensation) lines.push(`- Compensation: ${entry.compensation}`);
    if (entry.techStack.length) lines.push(`- Tech stack: ${entry.techStack.join(', ')}`);
    if (entry.interviewRound) lines.push(`- Interview round: ${entry.interviewRound}`);
    if (entry.nextAction) lines.push(`- Next action: ${entry.nextAction}`);
    if (entry.requirements) lines.push(`- Requirements: ${entry.requirements.replace(/\n/g, ' ')}`);
    if (entry.rejectionReason) lines.push(`- Rejection reason: ${entry.rejectionReason.replace(/\n/g, ' ')}`);
    if (entry.notes) lines.push(`- Notes: ${entry.notes.replace(/\n/g, ' ')}`);
    lines.push(`- Updated: ${entry.updatedAt}`, '');
  }
  return `${lines.join('\n')}\n`;
};

const exportJson = (entries = list()) => ({
  version: 1,
  exportedAt: new Date().toISOString(),
  summary: summary(entries),
  entries,
});

const seed = () => {
  const target = file();
  if (!fs.existsSync(target)) {
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    writeTextAtomic(target, `${JSON.stringify(empty(), null, 2)}\n`);
  }
};

module.exports = {
  STATUSES,
  REMOTE,
  SOURCES,
  PRIORITIES,
  file,
  load,
  list,
  summary,
  create,
  update,
  remove,
  sync,
  toMarkdown,
  exportJson,
  seed,
};
