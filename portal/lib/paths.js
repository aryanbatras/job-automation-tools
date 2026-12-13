'use strict';

// Every path the portal touches is derived from the repository root so the
// server can be started from any working directory.
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const localDir = path.join(root, 'linkedin', 'content', 'local');

const dataDir = () =>
  process.env.PORTAL_DATA_DIR
    ? path.resolve(process.env.PORTAL_DATA_DIR)
    : path.join(root, 'portal', 'data');

module.exports = {
  root,
  localDir,
  dataDir,
  publicDir: path.join(root, 'portal', 'public'),
  taskScript: path.join(root, 'linkedin', 'automation', 'scripts', 'task.js'),
};
