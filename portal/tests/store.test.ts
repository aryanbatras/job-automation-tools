import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertId,
  dataPath,
  newRunId,
  readJson,
  RUN_ID,
  StoreError,
  writeJsonAtomic,
} from "@/lib/server/store";

describe("store", () => {
  it("round-trips JSON atomically with owner-only permissions", () => {
    const file = dataPath("store-roundtrip.json");
    writeJsonAtomic(file, { hello: "world" });
    expect(readJson(file, null)).toEqual({ hello: "world" });
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
  });

  it("returns the fallback only when the file is missing", () => {
    expect(readJson(dataPath("missing.json"), { fallback: true })).toEqual({ fallback: true });
  });

  it("rejects invalid JSON with a typed error", () => {
    const file = dataPath("broken.json");
    fs.writeFileSync(file, "{not json");
    expect(() => readJson(file, null)).toThrowError(StoreError);
    try {
      readJson(file, null);
    } catch (error) {
      expect((error as StoreError).status).toBe(422);
      expect((error as StoreError).reason).toBe("invalid_json");
    }
  });

  it("validates ids against an exact pattern", () => {
    expect(assertId("linkedin-123", /^linkedin-\d+$/, "bad")).toBe("linkedin-123");
    expect(() => assertId("../../etc/passwd", /^linkedin-\d+$/, "bad")).toThrowError(StoreError);
  });

  it("mints run ids that match the store pattern", () => {
    expect(newRunId()).toMatch(RUN_ID);
  });

  it("mints a date and a four digit count, e.g. run-13122026-0001", () => {
    expect(newRunId(new Date(2026, 11, 13))).toMatch(/^run-13122026-\d{4}$/);
    expect(newRunId(new Date(2026, 0, 5))).toMatch(/^run-05012026-\d{4}$/);
  });

  it("refuses to write beyond the size cap", () => {
    const file = dataPath("huge.json");
    expect(() => writeJsonAtomic(file, "x".repeat(9 * 1024 * 1024))).toThrowError(StoreError);
    expect(fs.existsSync(file)).toBe(false);
    expect(fs.readdirSync(path.dirname(file)).some((name) => name.startsWith(".huge.json"))).toBe(false);
  });
});
