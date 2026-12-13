/**
 * Starts the portal on the local network so a phone on the same Wi-Fi or
 * hotspot can reach it. Loopback still works with no key.
 *
 * Binding to 0.0.0.0 is intentional, but every non-loopback request must pass
 * the key gate in middleware.ts. The key lives in data/access.json, which is
 * untracked, and is exported to the server through the environment.
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { networkInterfaces, hostname } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const dataDir = path.join(root, "data");
const keyFile = path.join(dataDir, "access.json");

function loadKey() {
  mkdirSync(dataDir, { recursive: true });
  try {
    const stored = JSON.parse(readFileSync(keyFile, "utf8"));
    if (typeof stored?.key === "string" && stored.key.length >= 16) return stored.key;
  } catch {
    // Missing or unreadable: a fresh key is the safe default.
  }
  const key = randomBytes(24).toString("base64url");
  writeFileSync(keyFile, `${JSON.stringify({ version: 1, key }, null, 2)}\n`, { mode: 0o600 });
  return key;
}

function bonjourName() {
  try {
    return `${execFileSync("scutil", ["--get", "LocalHostName"], { encoding: "utf8" }).trim()}.local`;
  } catch {
    return `${hostname().replace(/\.local$/i, "")}.local`;
  }
}

const key = loadKey();
const addresses = Object.values(networkInterfaces())
  .flat()
  .filter((entry) => entry && entry.family === "IPv4" && !entry.internal)
  .map((entry) => entry.address);

const args = [process.argv.includes("--prod") ? "start" : "dev", "-H", "0.0.0.0", "-p", "4311"];
const next = path.join(root, "node_modules", "next", "dist", "bin", "next");

console.log(`portal  http://127.0.0.1:4311`);
console.log(`phone   http://${bonjourName()}:4311  (pair in Settings → Phone access)`);
if (addresses.length > 0) console.log(`lan     ${addresses.map((address) => `http://${address}:4311`).join("  ")}`);

const child = spawn(process.execPath, [next, ...args], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, PORTAL_ACCESS_KEY: key },
});

// Bonjour announcement so the Android app finds the Mac after an address
// change. dns-sd ships with macOS; nothing to install.
const advert = spawn("/usr/bin/dns-sd", ["-R", "Job Portal", "_jobportal._tcp", "local", "4311"], {
  stdio: "ignore",
});

function stopAdvert() {
  if (!advert.killed) advert.kill();
}
process.on("exit", stopAdvert);
process.on("SIGINT", () => {
  stopAdvert();
  child.kill("SIGINT");
});
process.on("SIGTERM", () => {
  stopAdvert();
  child.kill("SIGTERM");
});

child.on("exit", (code, signal) => {
  stopAdvert();
  process.exit(signal ? 1 : (code ?? 1));
});
