'use strict';

// The automation history already lives in linkedin/content/local. The portal
// reads it, appends to it in the same format, and derives reliability metrics
// from it instead of inventing a second source of truth.
const fs = require('node:fs');
const path = require('node:path');
const { localDir } = require('./paths');
const { writeTextAtomic, read, StoreError } = require('./json-files');

const applicationsFile = path.join(localDir, 'applications.json');
const markdownFile = path.join(localDir, 'applications.md');
const perIdDir = path.join(localDir, 'applications');

const TABLE_HEADER = '# Applications\n\n| When | Job | Company | Location | Result | Detail |\n|---|---|---|---|---|---|\n';

const nowStamp = () => new Date().toISOString().slice(0, 19);

const cleanText = (value, max = 500) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);

const normalize = (record) => {
  const id = String(record.id || '').trim();
  return {
    job: cleanText(record.job, 300),
    company: cleanText(record.company, 200),
    location: cleanText(record.location, 200),
    url: /^https?:\/\//i.test(String(record.url || '')) ? String(record.url) : id ? `https://www.linkedin.com/jobs/view/${id}/` : '',
    id,
    result: cleanText(record.result, 60) || 'unknown',
    reason: cleanText(record.reason, 500),
    gaps: Array.isArray(record.gaps) ? record.gaps.map((gap) => cleanText(gap, 300)).filter(Boolean).slice(0, 50) : [],
    questions: Array.isArray(record.questions)
      ? record.questions.slice(0, 100).map((question) => ({
          label: cleanText(question.label, 300),
          value: question.value == null ? null : cleanText(question.value, 300),
          type: cleanText(question.type, 40) || undefined,
          reason: cleanText(question.reason, 120) || undefined,
          source: cleanText(question.source, 60) || undefined,
        }))
      : [],
    when: cleanText(record.when, 40) || nowStamp(),
  };
};

const readStore = () => {
  try {
    const value = read('applications');
    return Array.isArray(value) ? value : [];
  } catch (error) {
    if (error instanceof StoreError && error.status === 404) return [];
    throw error;
  }
};

const readPerId = () => {
  let names = [];
  try {
    names = fs.readdirSync(perIdDir).filter((name) => name.endsWith('.json'));
  } catch {
    return [];
  }
  const records = [];
  for (const name of names) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}\.json$/.test(name)) continue;
    try {
      const record = JSON.parse(fs.readFileSync(path.join(perIdDir, name), 'utf8'));
      if (record && typeof record === 'object' && !Array.isArray(record)) {
        records.push({ ...record, id: record.id || name.replace(/\.json$/, '') });
      }
    } catch {
      // A malformed one-off record must not hide the rest of the history.
    }
  }
  return records;
};

const readAll = () => {
  const merged = new Map();
  for (const record of [...readStore(), ...readPerId()]) {
    const normalized = normalize(record);
    const key = `${normalized.id}|${normalized.when}|${normalized.result}`;
    const existing = merged.get(key);
    if (!existing || (normalized.questions.length || 0) > (existing.questions.length || 0)) {
      merged.set(key, normalized);
    }
  }
  return [...merged.values()].sort((left, right) => String(right.when).localeCompare(String(left.when)));
};

const writePerIdRecord = (record) => {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(record.id)) return;
  fs.mkdirSync(perIdDir, { recursive: true, mode: 0o700 });
  writeTextAtomic(path.join(perIdDir, `${record.id}.json`), `${JSON.stringify(record, null, 2)}\n`);
};

const markdownRow = (record) => {
  const detail = (record.reason || (record.gaps || []).slice(0, 4).join('; ') || '').replace(/\|/g, '/');
  return `| ${record.when} | ${record.job} | ${record.company} | ${record.location} | ${record.result} | ${detail} |\n`;
};

const append = (records, { when } = {}) => {
  const stamp = when || nowStamp();
  const incoming = records.map((record) => normalize({ ...record, when: record.when || stamp }));
  const existing = readStore();
  const seen = new Set(existing.map((record) => `${record.id}|${record.when}|${record.result}`));
  const added = [];
  for (const record of incoming) {
    const key = `${record.id}|${record.when}|${record.result}`;
    if (seen.has(key)) continue;
    seen.add(key);
    added.push(record);
    existing.push(record);
  }
  if (added.length > 0) {
    writeTextAtomic(applicationsFile, `${JSON.stringify(existing, null, 2)}\n`);
    let markdown = '';
    try {
      markdown = fs.readFileSync(markdownFile, 'utf8');
    } catch {
      markdown = TABLE_HEADER;
    }
    if (!markdown.trim()) markdown = TABLE_HEADER;
    if (!markdown.endsWith('\n')) markdown += '\n';
    fs.writeFileSync(markdownFile, markdown + added.map(markdownRow).join(''), { mode: 0o600 });
    for (const record of added) writePerIdRecord(record);
  }
  return added;
};

const FAILURE_RESULTS = new Set([
  'error',
  'task_failed',
  'needs_answers',
  'field_validation_error',
  'field_timeout',
  'manual_step',
  'step_stalled',
  'submission_unverified',
  'blocked',
]);

const dayKey = (value) => String(value || '').slice(0, 10);

const metrics = (records = readAll()) => {
  const counts = new Map();
  for (const record of records) counts.set(record.result, (counts.get(record.result) || 0) + 1);
  const submitted = counts.get('submitted') || 0;
  const unverified = counts.get('submission_unverified') || 0;
  const failed = records.filter((record) => FAILURE_RESULTS.has(record.result)).length;
  const attempted = submitted + unverified + failed;
  const successRate = attempted > 0 ? Math.round((submitted / attempted) * 1000) / 10 : null;

  const failures = new Map();
  for (const record of records) {
    if (!FAILURE_RESULTS.has(record.result)) continue;
    const reason = (record.reason || record.result).split(/\s*[|;]\s*/)[0].slice(0, 120);
    failures.set(reason, (failures.get(reason) || 0) + 1);
  }

  const gaps = new Map();
  for (const record of records) {
    for (const gap of record.gaps || []) {
      const label = String(gap).replace(/\s*\([^)]*\)\s*$/, '').trim();
      if (label) gaps.set(label, (gaps.get(label) || 0) + 1);
    }
  }

  const daily = [];
  const today = new Date();
  for (let offset = 13; offset >= 0; offset -= 1) {
    const date = new Date(today.getTime() - offset * 86_400_000).toISOString().slice(0, 10);
    const dayRecords = records.filter((record) => dayKey(record.when) === date);
    daily.push({
      date,
      total: dayRecords.length,
      submitted: dayRecords.filter((record) => record.result === 'submitted').length,
      failed: dayRecords.filter((record) => FAILURE_RESULTS.has(record.result)).length,
    });
  }

  return {
    total: records.length,
    submitted,
    unverified,
    failed,
    skipped: counts.get('skipped') || 0,
    alreadyApplied: counts.get('already_applied') || 0,
    attempted,
    successRate,
    byResult: [...counts.entries()]
      .map(([result, count]) => ({ result, count }))
      .sort((left, right) => right.count - left.count),
    topFailures: [...failures.entries()]
      .map(([reason, count]) => ({ reason, count }))
      .sort((left, right) => right.count - left.count)
      .slice(0, 8),
    openQuestions: [...gaps.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((left, right) => right.count - left.count)
      .slice(0, 10),
    daily,
    lastAppliedAt: records[0]?.when || null,
  };
};

module.exports = {
  applicationsFile,
  markdownFile,
  perIdDir,
  readAll,
  append,
  metrics,
  normalize,
  nowStamp,
  FAILURE_RESULTS,
};
