'use strict';

// The portal never accepts a path from a client. Every readable or writable
// JSON file is addressed by a fixed key in this table, so a traversal attempt
// cannot escape the local content store.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { root, localDir, dataDir } = require('./paths');

const MAX_JSON_BYTES = 8 * 1024 * 1024;

const local = (name) => path.join(localDir, name);

const FILES = {
  preferences: {
    label: 'Search preferences',
    file: () => local('preferences.json'),
    archive: 'linkedin/content/local/preferences.json',
    editable: true,
    format: 'preferences',
  },
  'answer-bank': {
    label: 'Answer bank',
    file: () => local('answer-bank.json'),
    archive: 'linkedin/content/local/answer-bank.json',
    editable: true,
    format: 'answer-bank',
  },
  'learned-answers': {
    label: 'Learned answers',
    file: () => local('learned-answers.json'),
    archive: 'linkedin/content/local/learned-answers.json',
    editable: true,
    format: 'learned-answers',
  },
  'pending-answers': {
    label: 'Pending answers',
    file: () => local('pending-answers.json'),
    archive: 'linkedin/content/local/pending-answers.json',
    editable: true,
    format: 'pending-answers',
  },
  'field-gaps': {
    label: 'Field gaps',
    file: () => local('field-gaps.json'),
    archive: 'linkedin/content/local/field-gaps.json',
    editable: true,
    format: 'field-gaps',
  },
  'site-policies': {
    label: 'Site policies',
    file: () => local('site-policies.json'),
    archive: 'linkedin/content/local/site-policies.json',
    editable: true,
    format: 'site-policies',
  },
  profile: {
    label: 'Confirmed profile',
    file: () => local('profile.json'),
    archive: 'linkedin/content/local/profile.json',
    editable: false,
    format: 'profile',
    note: 'Profile facts are confirmed through onboarding; download it, but edit it with the profile store so preflight can verify every field.',
  },
  applications: {
    label: 'Application history',
    file: () => local('applications.json'),
    archive: 'linkedin/content/local/applications.json',
    editable: false,
    format: 'applications',
    note: 'Written by the automation runner and the ingest endpoint.',
  },
  tracker: {
    label: 'Job tracker',
    file: () => path.join(dataDir(), 'tracker.json'),
    archive: 'portal/data/tracker.json',
    editable: false,
    format: 'tracker',
    note: 'Edit tracker entries through the tracker API so ids and timestamps stay consistent.',
  },
  settings: {
    label: 'Portal settings',
    file: () => path.join(dataDir(), 'settings.json'),
    archive: 'portal/data/settings.json',
    editable: false,
    format: 'settings',
  },
};

class StoreError extends Error {
  constructor(status, reason, details) {
    super(reason);
    this.status = status;
    this.reason = reason;
    this.details = details;
  }
}

const readRaw = (key) => {
  const entry = FILES[key];
  if (!entry) throw new StoreError(404, 'unknown_file');
  const file = entry.file();
  try {
    const stat = fs.statSync(file);
    if (stat.size > MAX_JSON_BYTES) throw new StoreError(413, 'file_too_large');
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error instanceof StoreError) throw error;
    if (error.code === 'ENOENT') {
      if (key === 'tracker') return JSON.stringify({ version: 1, entries: [] });
      throw new StoreError(404, 'file_missing');
    }
    throw new StoreError(500, 'file_unreadable');
  }
};

const read = (key) => {
  const text = readRaw(key);
  try {
    return JSON.parse(text);
  } catch {
    throw new StoreError(422, 'invalid_json');
  }
};

const writeTextAtomic = (file, text) => {
  if (Buffer.byteLength(text) > MAX_JSON_BYTES) throw new StoreError(413, 'file_too_large');
  const directory = path.dirname(file);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temporary = path.join(directory, `.${path.basename(file)}.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporary, text, { mode: 0o600 });
    fs.renameSync(temporary, file);
    if (process.platform !== 'win32') fs.chmodSync(file, 0o600);
  } catch (error) {
    try {
      fs.rmSync(temporary, { force: true });
    } catch {
      // Nothing to clean up.
    }
    throw new StoreError(500, 'file_write_failed', { code: error.code });
  }
};

const validatePreferences = (value) => {
  const errors = [];
  const isText = (candidate) => typeof candidate === 'string' && candidate.trim() !== '';
  const isInt = (candidate) => Number.isInteger(candidate) && candidate >= 1;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return ['$'];
  if (value.version !== 1) errors.push('version');
  const search = value.search;
  if (!search || typeof search !== 'object') {
    errors.push('search');
  } else {
    const keywords = search.keywords;
    const keywordOk =
      isText(keywords) ||
      (Array.isArray(keywords) && keywords.length > 0 && keywords.every(isText));
    if (!keywordOk) errors.push('search.keywords');
    for (const key of ['maxPages', 'maxApplications']) {
      if (!isInt(search[key])) errors.push(`search.${key}`);
    }
    if (search.datePosted !== undefined && !['1h', '24h', '7d', '30d', 'any'].includes(search.datePosted)) {
      errors.push('search.datePosted');
    }
    if (search.maxAttempts !== undefined && !isInt(search.maxAttempts)) errors.push('search.maxAttempts');
  }
  const targets = value.targets;
  if (!targets || typeof targets !== 'object') {
    errors.push('targets');
  } else {
    for (const key of ['includeTitles', 'excludeTitles', 'excludeCompanies', 'excludeWords']) {
      if (targets[key] !== undefined && (!Array.isArray(targets[key]) || !targets[key].every(isText))) {
        errors.push(`targets.${key}`);
      }
    }
    if (targets.titlePatterns !== undefined) {
      if (!Array.isArray(targets.titlePatterns) || !targets.titlePatterns.every(isText)) {
        errors.push('targets.titlePatterns');
      } else {
        for (const pattern of targets.titlePatterns) {
          try {
            new RegExp(pattern);
          } catch {
            errors.push('targets.titlePatterns');
            break;
          }
        }
      }
    }
  }
  if (!value.answers || typeof value.answers !== 'object') {
    errors.push('answers');
  } else {
    if (!isText(value.answers.resumeFile)) errors.push('answers.resumeFile');
    if (typeof value.answers.autoFillUnknown !== 'boolean') errors.push('answers.autoFillUnknown');
  }
  if (!value.policy || typeof value.policy !== 'object') {
    errors.push('policy');
  } else {
    for (const key of ['requireVerifiedSubmission', 'stopOnChallenge']) {
      if (typeof value.policy[key] !== 'boolean') errors.push(`policy.${key}`);
    }
    if (!Number.isInteger(value.policy.fieldTimeoutSeconds) || value.policy.fieldTimeoutSeconds < 5) {
      errors.push('policy.fieldTimeoutSeconds');
    }
  }
  if (!value.logging || !isText(value.logging.markdownFile)) errors.push('logging.markdownFile');
  return errors;
};

const validateAnswerBank = (value) => {
  if (!value || typeof value !== 'object' || !Array.isArray(value.entries)) return ['entries'];
  const errors = [];
  value.entries.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`entries.${index}`);
      return;
    }
    const label = entry.question || entry.label;
    if (typeof label !== 'string' || !label.trim()) errors.push(`entries.${index}.label`);
    const status = entry.status;
    const value = entry.answer ?? entry.value;
    const answered = status === undefined || status === 'answered';
    if (answered && (typeof value !== 'string' || !value.trim())) errors.push(`entries.${index}.value`);
    if (status !== undefined && !['answered', 'prefer_not_to_disclose', 'not_applicable'].includes(status)) {
      errors.push(`entries.${index}.status`);
    }
    if (entry.keywords !== undefined && (!Array.isArray(entry.keywords) || !entry.keywords.every((word) => typeof word === 'string'))) {
      errors.push(`entries.${index}.keywords`);
    }
  });
  return errors;
};

const VALIDATORS = {
  preferences: validatePreferences,
  'answer-bank': validateAnswerBank,
};

const write = (key, value) => {
  const entry = FILES[key];
  if (!entry) throw new StoreError(404, 'unknown_file');
  if (!entry.editable) throw new StoreError(403, 'file_read_only', { note: entry.note });
  if (value === undefined) throw new StoreError(400, 'body_required');
  const validate = VALIDATORS[entry.format];
  if (validate) {
    const errors = validate(value);
    if (errors.length > 0) throw new StoreError(422, 'invalid_content', { errors });
  }
  writeTextAtomic(entry.file(), `${JSON.stringify(value, null, 2)}\n`);
  return value;
};

const update = (key, mutator) => {
  const current = read(key);
  const next = mutator(current);
  return write(key, next);
};

const listFiles = () => {
  const entries = [];
  for (const [key, entry] of Object.entries(FILES)) {
    const file = entry.file();
    let stat = null;
    try {
      stat = fs.statSync(file);
    } catch {
      stat = null;
    }
    entries.push({
      key,
      label: entry.label,
      editable: entry.editable,
      format: entry.format,
      note: entry.note || '',
      exists: Boolean(stat),
      bytes: stat ? stat.size : 0,
      updatedAt: stat ? stat.mtime.toISOString() : null,
      archive: entry.archive,
    });
  }
  return entries;
};

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value;
  }
  return table;
})();

const crc32 = (buffer) => {
  let value = -1;
  for (const byte of buffer) value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  return (value ^ -1) >>> 0;
};

const dosDateTime = (date) => {
  const time = ((date.getHours() & 31) << 11) | ((date.getMinutes() & 63) << 5) | ((date.getSeconds() / 2) & 31);
  const day = (((date.getFullYear() - 1980) & 127) << 9) | (((date.getMonth() + 1) & 15) << 5) | (date.getDate() & 31);
  return { time, day };
};

// A store-only (uncompressed) ZIP. Keeping this in-house avoids a runtime
// dependency just to hand the owner their own JSON files.
const zip = (files) => {
  const now = new Date();
  const { time, day } = dosDateTime(now);
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const data = Buffer.isBuffer(file.data) ? file.data : Buffer.from(String(file.data), 'utf8');
    const crc = crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x0800, 6);
    header.writeUInt16LE(0, 8);
    header.writeUInt16LE(time, 10);
    header.writeUInt16LE(day, 12);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(name.length, 26);
    header.writeUInt16LE(0, 28);
    chunks.push(header, name, data);

    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt16LE(20, 4);
    record.writeUInt16LE(20, 6);
    record.writeUInt16LE(0x0800, 8);
    record.writeUInt16LE(0, 10);
    record.writeUInt16LE(time, 12);
    record.writeUInt16LE(day, 14);
    record.writeUInt32LE(crc, 16);
    record.writeUInt32LE(data.length, 20);
    record.writeUInt32LE(data.length, 24);
    record.writeUInt16LE(name.length, 28);
    record.writeUInt16LE(0, 30);
    record.writeUInt16LE(0, 32);
    record.writeUInt16LE(0, 34);
    record.writeUInt16LE(0, 36);
    record.writeUInt32LE(0, 38);
    record.writeUInt32LE(offset, 42);
    central.push(record, name);
    offset += header.length + name.length + data.length;
  }
  const centralBuffer = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuffer.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...chunks, centralBuffer, end]);
};

const exportZip = () => {
  const files = [];
  for (const entry of Object.values(FILES)) {
    try {
      const text = fs.readFileSync(entry.file(), 'utf8');
      if (Buffer.byteLength(text) > MAX_JSON_BYTES) continue;
      files.push({ name: entry.archive, data: text });
    } catch {
      // A file that does not exist yet is simply not part of the archive.
    }
  }
  const stamp = new Date().toISOString().slice(0, 10);
  return { filename: `job-portal-export-${stamp}.zip`, buffer: zip(files), count: files.length };
};

module.exports = {
  FILES,
  StoreError,
  read,
  readRaw,
  write,
  update,
  listFiles,
  validatePreferences,
  validateAnswerBank,
  writeTextAtomic,
  exportZip,
  zip,
  localDir,
  root,
};
