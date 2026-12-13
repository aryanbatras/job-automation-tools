/**
 * Starts a Cloudflare quick tunnel to the local portal, so a phone on mobile
 * data can reach it from any network.
 *
 * The tunnel URL is public. The portal still needs the access key on every
 * request, and the key is checked by middleware.ts. The pairing link below is
 * the only link that carries the key; it lands in an HttpOnly cookie once.
 *
 * Stop with Ctrl+C. Nothing is installed and no account is used.
 */
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const dataDir = path.join(root, "data");
const keyFile = path.join(dataDir, "access.json");
const tunnelFile = path.join(dataDir, "tunnel.json");
const PORTAL = process.env.JOB_PORTAL_URL || "http://127.0.0.1:4311";

function readKey() {
  try {
    const stored = JSON.parse(readFileSync(keyFile, "utf8"));
    if (typeof stored?.key === "string" && stored.key.length >= 16) return stored.key;
  } catch {
    // The portal creates this file on start.
  }
  return null;
}

const key = readKey();
if (!key) {
  console.error("No access key. Start the portal first: npm run portal");
  process.exit(2);
}

async function portalUp() {
  try {
    const response = await fetch(`${PORTAL}/api/health`, { signal: AbortSignal.timeout(2000) });
    return response.ok;
  } catch {
    return false;
  }
}

if (!(await portalUp())) {
  console.error(`The portal is not answering at ${PORTAL}. Start it with: npm run portal`);
  process.exit(2);
}

mkdirSync(dataDir, { recursive: true });
const child = spawn("cloudflared", ["tunnel", "--url", PORTAL, "--no-autoupdate"], {
  stdio: ["ignore", "pipe", "pipe"],
});

let settled = false;
let buffer = "";

function cleanup() {
  try {
    rmSync(tunnelFile, { force: true });
  } catch {
    // Nothing to remove.
  }
}

function fail(message) {
  if (settled) return;
  settled = true;
  clearTimeout(timer);
  console.error(message);
  child.kill("SIGTERM");
  cleanup();
  process.exitCode = 1;
}

const timer = setTimeout(() => fail("cloudflared did not publish a URL in 40 seconds."), 40_000);

function handle(chunk) {
  buffer += chunk.toString("utf8");
  if (settled) return;
  const match = buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
  if (!match) return;
  settled = true;
  clearTimeout(timer);
  const url = match[0];
  const pairUrl = `${url}/?k=${encodeURIComponent(key)}`;
  writeFileSync(
    tunnelFile,
    `${JSON.stringify({ version: 1, url, startedAt: new Date().toISOString(), pid: child.pid ?? null }, null, 2)}\n`,
    { mode: 0o600 },
  );
  console.log("");
  console.log(`Tunnel   ${url}`);
  console.log(`Pairing  ${pairUrl}`);
  console.log("");
  console.log("Open the pairing link once on the phone. It keeps a cookie.");
  console.log("Keep this command running. Ctrl+C closes the tunnel.");
  console.log("The URL is public. Anyone without the key gets a 403 page.");
}

child.stdout.on("data", handle);
child.stderr.on("data", handle);
child.on("error", (error) => fail(`cloudflared could not start: ${error.message}`));
child.on("exit", (code) => {
  cleanup();
  if (!settled) fail(`cloudflared exited with code ${code ?? "unknown"} before it published a URL.`);
});

function stop(signal) {
  cleanup();
  child.kill(signal === "SIGINT" ? "SIGINT" : "SIGTERM");
}
process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));
process.on("exit", cleanup);
