import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// The server modules resolve every path at import time. Give each test file a
// throwaway repository root so a test can never touch the real profile,
// answer bank, or application history.
const root = fs.mkdtempSync(path.join(os.tmpdir(), "job-portal-test-"));
fs.mkdirSync(path.join(root, "linkedin", "content", "local"), { recursive: true });
fs.mkdirSync(path.join(root, "portal", "data"), { recursive: true });

process.env.JOB_AUTOMATE_ROOT = root;
process.env.PORTAL_DATA_DIR = path.join(root, "portal", "data");
// No queue worker in tests: it would spawn an OpenCode process.
process.env.PORTAL_DISABLE_EMAIL_WORKER = "1";
