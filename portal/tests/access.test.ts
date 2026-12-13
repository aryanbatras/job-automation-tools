import { describe, expect, it } from "vitest";
import {
  accessUrl,
  hostnameOf,
  isLocalHost,
  isLocalNetworkHost,
  isLoopbackHost,
  isPrivateHost,
  isTunnelHost,
  tokenMatches,
} from "@/lib/access";
import { orderAddresses } from "@/lib/server/access";

describe("host guard", () => {
  it("accepts loopback forms", () => {
    for (const host of ["127.0.0.1:4311", "localhost:4311", "[::1]:4311"]) {
      expect(isLoopbackHost(host), host).toBe(true);
    }
  });

  it("accepts the machine's Bonjour name", () => {
    expect(isLocalHost("Aryans-MacBook-Air.local:4311")).toBe(true);
    expect(isLocalHost("mac.local")).toBe(true);
  });

  it("accepts quick tunnel hosts but never as loopback", () => {
    expect(isTunnelHost("quiet-river-1234.trycloudflare.com")).toBe(true);
    expect(isTunnelHost("abc.cfargotunnel.com")).toBe(true);
    expect(isTunnelHost("evil-trycloudflare.com")).toBe(false);
    expect(isTunnelHost("trycloudflare.com.evil.example")).toBe(false);
    expect(isLoopbackHost("quiet-river-1234.trycloudflare.com")).toBe(false);
    expect(isLocalNetworkHost("quiet-river-1234.trycloudflare.com")).toBe(false);
  });

  it("accepts private addresses only", () => {
    expect(isPrivateHost("10.169.213.243:4311")).toBe(true);
    expect(isPrivateHost("172.20.10.2:4311")).toBe(true);
    expect(isPrivateHost("192.168.1.20:4311")).toBe(true);
    expect(isPrivateHost("203.0.113.5:4311")).toBe(false);
  });

  it("rejects names that only look local", () => {
    expect(isLocalNetworkHost("10.0.0.1.evil.com")).toBe(false);
    expect(isLocalNetworkHost("mac.local.evil.com")).toBe(false);
    expect(isLocalNetworkHost("portal.example.com")).toBe(false);
  });

  it("parses the hostname without the port", () => {
    expect(hostnameOf("Aryans-MacBook-Air.local:4311")).toBe("aryans-macbook-air.local");
    expect(hostnameOf("not a host")).toBeNull();
  });
});

describe("access key", () => {
  const key = "0123456789abcdef0123456789abcdef";

  it("matches only the exact key", () => {
    expect(tokenMatches(key, key)).toBe(true);
    expect(tokenMatches(`${key}x`, key)).toBe(false);
    expect(tokenMatches(key.slice(0, -1), key)).toBe(false);
    expect(tokenMatches(null, key)).toBe(false);
  });

  it("fails closed without a usable key", () => {
    expect(tokenMatches("short", "short")).toBe(false);
    expect(tokenMatches(key, "")).toBe(false);
    expect(tokenMatches(key, undefined)).toBe(false);
  });
});

describe("pairing URL", () => {
  it("carries the key as a query parameter", () => {
    expect(accessUrl("mac.local:4311", "abc def")).toBe("http://mac.local:4311/?k=abc%20def");
  });
});

describe("address order", () => {
  it("puts the default route interface first", () => {
    const points = orderAddresses(
      [
        { interface: "en1", address: "192.168.1.9" },
        { interface: "en0", address: "10.0.0.5" },
      ],
      "en0",
    );
    expect(points.map((point) => point.url)).toEqual(["http://10.0.0.5:4311", "http://192.168.1.9:4311"]);
    expect(points[0].primary).toBe(true);
    expect(points[1].primary).toBe(false);
  });

  it("still returns the other interfaces when the default is unknown", () => {
    const points = orderAddresses([{ interface: "en0", address: "10.0.0.5" }], null);
    expect(points).toHaveLength(1);
    expect(points[0].primary).toBe(true);
  });
});
