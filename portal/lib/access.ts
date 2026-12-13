/**
 * Network access rules for the portal.
 *
 * The app is single-user and local. Loopback needs nothing. A phone on the
 * same Wi-Fi or hotspot may connect, but only with the access key: the Wi-Fi
 * password alone is not authentication. `.local` names survive DHCP changes,
 * so the phone bookmark keeps working when the address moves.
 */

export const ACCESS_COOKIE = "portal_access";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export function hostnameOf(host: string): string | null {
  try {
    return new URL(`http://${host}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function isLoopbackHost(host: string): boolean {
  const hostname = hostnameOf(host);
  return hostname !== null && LOOPBACK_HOSTS.has(hostname);
}

/** Bonjour names end in `.local` and are resolved on the local link only. */
export function isLocalHost(host: string): boolean {
  const hostname = hostnameOf(host);
  return hostname !== null && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.local$/.test(hostname);
}

function isPrivateIpv4(hostname: string): boolean {
  const parts = hostname.split(".");
  if (parts.length !== 4) return false;
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
  if (octets.some((octet) => Number.isNaN(octet) || octet > 255)) return false;
  const [a, b] = octets;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}

/** Private addresses are reachable only from the same network. */
export function isPrivateHost(host: string): boolean {
  const hostname = hostnameOf(host);
  return hostname !== null && isPrivateIpv4(hostname);
}

/** Hosts a phone on the same network may use. Loopback is handled separately. */
export function isLocalNetworkHost(host: string): boolean {
  return isLocalHost(host) || isPrivateHost(host);
}

/**
 * A public tunnel host. Cloudflare quick tunnels get a random
 * `<name>.trycloudflare.com` name. The host is public, so it always needs the
 * access key; it is never treated as loopback.
 */
export function isTunnelHost(host: string): boolean {
  const hostname = hostnameOf(host);
  return hostname !== null && /^[a-z0-9][a-z0-9-]*\.(?:trycloudflare|cfargotunnel)\.com$/.test(hostname);
}

/**
 * Constant-time string compare. Edge middleware cannot import node:crypto, and
 * a plain === leaks the matching prefix length through timing.
 */
export function tokenMatches(given: string | null | undefined, expected: string | undefined): boolean {
  if (!given || !expected || expected.length < 16) return false;
  const length = Math.max(given.length, expected.length);
  let diff = given.length ^ expected.length;
  for (let index = 0; index < length; index += 1) {
    diff |= (given.charCodeAt(index) || 0) ^ (expected.charCodeAt(index) || 0);
  }
  return diff === 0;
}

/** The link the phone opens once. The key lands in a cookie and leaves the URL. */
export function accessUrl(host: string, key: string): string {
  return `http://${host}/?k=${encodeURIComponent(key)}`;
}
