import { describe, expect, it } from "vitest";
import {
  advanceCursor,
  advanceSearchCursor,
  cursorKey,
  getCursor,
  listCursors,
  MAX_SEEN_IDS,
  nextSearchStep,
  resetCursor,
} from "@/lib/server/cursors";
import { createRunJournal, finishRun, getRun } from "@/lib/server/runs";
import { newRunId } from "@/lib/server/store";

const scrapeRun = (inputs: { keywords?: string[]; remoteOnly?: boolean } = {}) => {
  const run = createRunJournal(
    newRunId(),
    "scrape",
    { keywords: inputs.keywords ?? ["react developer"], maxPages: 3, remoteOnly: inputs.remoteOnly ?? true },
    { authorized: false, authorization: null, agentName: "job-runner", model: null },
  );
  return run;
};

describe("cursor store", () => {
  it("builds a stable key and separates filter sets", () => {
    const base = { source: "linkedin-search" as const, keyword: "React Developer", filters: ["remote"] };
    expect(cursorKey(base)).toBe(cursorKey({ ...base, keyword: " react developer " }));
    expect(cursorKey(base)).toMatch(/^linkedin-search:react-developer:[a-f0-9]{8}$/);
    expect(cursorKey({ ...base, filters: ["remote", "entry"] })).not.toBe(cursorKey(base));
  });

  it("keeps the next page and the union of seen ids", () => {
    const key = cursorKey({ source: "linkedin-search", keyword: "node developer", filters: [] });
    const first = advanceCursor({
      key,
      source: "linkedin-search",
      keyword: "node developer",
      page: 1,
      seenIds: ["111", "222"],
      lastRunId: "run-1",
    });
    expect(first.nextPage).toBe(2);
    const second = advanceCursor({ key, page: 2, seenIds: ["222", "333"] });
    expect(second.nextPage).toBe(3);
    expect(second.seenIds).toEqual(["111", "222", "333"]);
    expect(getCursor(key).lastRunId).toBe("run-1");
  });

  it("caps the seen list and keeps the newest ids", () => {
    const key = cursorKey({ source: "linkedin-search", keyword: "cap test", filters: [] });
    advanceCursor({ key, page: 1, seenIds: Array.from({ length: MAX_SEEN_IDS + 20 }, (_, index) => String(index)) });
    const cursor = getCursor(key);
    expect(cursor.seenIds).toHaveLength(MAX_SEEN_IDS);
    expect(cursor.seenIds[cursor.seenIds.length - 1]).toBe(String(MAX_SEEN_IDS + 19));
  });

  it("marks an exhausted keyword and clears on reset", () => {
    const key = cursorKey({ source: "linkedin-search", keyword: "reset me", filters: [] });
    advanceCursor({ key, page: 4, seenIds: ["1"], exhausted: true });
    expect(getCursor(key).exhaustedAt).not.toBeNull();
    expect(getCursor(key).nextPage).toBe(4);
    const reset = resetCursor(key);
    expect(reset.nextPage).toBe(1);
    expect(reset.seenIds).toEqual([]);
    expect(reset.exhaustedAt).toBeNull();
  });

  it("returns the saved page and seen ids for a scrape run", () => {
    const run = scrapeRun();
    const key = cursorKey({ source: "linkedin-search", keyword: "react developer", filters: ["remote"] });
    advanceCursor({ key, source: "linkedin-search", keyword: "react developer", filters: ["remote"], page: 2, seenIds: ["4499538007"] });
    const step = nextSearchStep(run.id);
    expect(step.keyword).toBe("react developer");
    expect(step.page).toBe(3);
    expect(step.skipIds).toEqual(["4499538007"]);
    expect(step.exhausted).toBe(false);
    finishRun(run.id, "stopped");
  });

  it("moves to the next keyword when one is exhausted", () => {
    const run = scrapeRun({ keywords: ["react developer", "node developer"] });
    const key = cursorKey({ source: "linkedin-search", keyword: "react developer", filters: ["remote"] });
    advanceCursor({ key, page: 5, exhausted: true });
    const step = nextSearchStep(run.id);
    expect(step.keyword).toBe("node developer");
    expect(step.page).toBe(1);
    finishRun(run.id, "stopped");
  });

  it("advances the run cursor with the processed page", () => {
    const run = scrapeRun({ keywords: ["react developer"] });
    const result = advanceSearchCursor({ runId: run.id, keyword: "react developer", page: 1, seenIds: ["1", "2"] });
    expect(result.run.cursor.pageIndex).toBe(1);
    expect(result.run.counts.searches).toBe(1);
    const next = advanceSearchCursor({ runId: run.id, keyword: "react developer", page: 2, seenIds: ["3"], exhausted: true });
    expect(next.run.cursor.keywordIndex).toBe(1);
    expect(getRun(run.id).cursor.keywordIndex).toBe(1);
    expect(listCursors().some((cursor) => cursor.key === next.cursor.key && cursor.exhaustedAt)).toBe(true);
    finishRun(run.id, "stopped");
  });
});
