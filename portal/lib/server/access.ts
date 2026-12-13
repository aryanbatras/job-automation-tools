import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { hostname, networkInterfaces } from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { dataPath } from "./store";
import { accessUrl } from "../access";

/**
 * The key middleware.ts checks. The dev script generates it and passes it in
 * the environment; the settings page reads the same store to build the QR.
 */

const file = () => dataPath("access.json");

export interface TunnelAccess {
  url: string;
  pairUrl: string;
  startedAt: string;
}

/** The tunnel script writes data/tunnel.json while the quick tunnel is up. */
export function tunnelAccess(): TunnelAccess | null {
  const key = readAccessKey();
  try {
    const stored = JSON.parse(readFileSync(dataPath("tunnel.json"), "utf8")) as Partial<TunnelAccess>;
    if (!key || typeof stored.url !== "string" || !/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(stored.url)) {
      return null;
    }
    return {
      url: stored.url,
      pairUrl: `${stored.url}/?k=${encodeURIComponent(key)}`,
      startedAt: typeof stored.startedAt === "string" ? stored.startedAt : new Date(0).toISOString(),
    };
  } catch {
    return null;
  }
}

export interface AccessPoint {
  /** Interface name, for example en0. */
  interface: string;
  url: string;
  pairUrl: string;
  primary: boolean;
}

export function readAccessKey(): string | null {
  const fromEnv = process.env.PORTAL_ACCESS_KEY;
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  try {
    const stored = JSON.parse(readFileSync(file(), "utf8")) as { key?: unknown };
    return typeof stored.key === "string" && stored.key.length >= 16 ? stored.key : null;
  } catch {
    return null;
  }
}

export function ensureAccessKey(): string {
  const existing = readAccessKey();
  if (existing) return existing;
  mkdirSync(path.dirname(file()), { recursive: true });
  const key = randomBytes(24).toString("base64url");
  writeFileSync(file(), `${JSON.stringify({ version: 1, key }, null, 2)}\n`, { mode: 0o600 });
  return key;
}

export function bonjourHost(): string {
  try {
    const name = execFileSync("scutil", ["--get", "LocalHostName"], { encoding: "utf8" }).trim();
    if (name) return `${name}.local`;
  } catch {
    // Fall through to the kernel hostname.
  }
  return `${hostname().replace(/\.local$/i, "")}.local`;
}

function defaultInterface(): string | null {
  try {
    const output = execFileSync("route", ["-n", "get", "default"], { encoding: "utf8" });
    return /interface:\s*(\S+)/.exec(output)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** Pure so the ordering rule is testable without a live network. */
export function orderAddresses(
  entries: Array<{ interface: string; address: string }>,
  primaryInterface: string | null,
): AccessPoint[] {
  const sorted = [...entries].sort((left, right) => {
    if (left.interface === primaryInterface) return -1;
    if (right.interface === primaryInterface) return 1;
    return left.interface.localeCompare(right.interface);
  });
  return sorted.map((entry, index) => ({
    interface: entry.interface,
    url: `http://${entry.address}:4311`,
    pairUrl: "",
    primary: index === 0,
  }));
}

export function accessPoints(key: string): AccessPoint[] {
  const entries: Array<{ interface: string; address: string }> = [];
  for (const [name, addresses] of Object.entries(networkInterfaces())) {
    for (const entry of addresses ?? []) {
      if (entry.family !== "IPv4" || entry.internal) continue;
      entries.push({ interface: name, address: entry.address });
    }
  }
  return orderAddresses(entries, defaultInterface()).map((point) => ({
    ...point,
    pairUrl: accessUrl(point.url.replace(/^http:\/\//, ""), key),
  }));
}

export function phoneAccess(): { bonjourUrl: string; bonjourPairUrl: string; points: AccessPoint[] } | null {
  const key = readAccessKey();
  if (!key) return null;
  const host = bonjourHost();
  return {
    bonjourUrl: `http://${host}:4311`,
    bonjourPairUrl: accessUrl(`${host}:4311`, key),
    points: accessPoints(key),
  };
}
