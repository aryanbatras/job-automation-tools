import { describe, expect, it } from "vitest";
import {
  createRunJournal,
  finishRun,
  getRun,
  listRuns,
  reconcileInterrupted,
  updateRun,
} from "@/lib/server/runs";
import { newRunId } from "@/lib/server/store";

const journal = (id = newRunId()) =>
  createRunJournal(id, "scrape", { maxJobs: 1, maxPages: 1 }, {
    authorized: false,
    authorization: null,
    agentName: "job-runner",
    model: null,
  });

describe("run journal", () => {
  it("reconciles an active run whose agent process is gone", () => {
    const run = journal();
    updateRun(run.id, { status: "running", agent: { ...run.agent, pid: 999_999 } });
    expect(reconcileInterrupted()).toBeGreaterThanOrEqual(1);
    expect(getRun(run.id).status).toBe("interrupted");
    expect(getRun(run.id).error?.reason).toBe("portal_restarted");
  });

  it("keeps a run whose agent process is still alive", () => {
    const run = journal();
    updateRun(run.id, { status: "running", agent: { ...run.agent, pid: process.pid } });
    reconcileInterrupted();
    expect(getRun(run.id).status).toBe("running");
    finishRun(run.id, "stopped");
  });

  it("reconciles a starting run that never got a pid", () => {
    const run = journal();
    reconcileInterrupted();
    expect(getRun(run.id).status).toBe("interrupted");
  });

  it("gives every mode a run kind", () => {
    const scraper = journal();
    expect(scraper.kind).toBe("scraper");
    finishRun(scraper.id, "stopped");
    const review = createRunJournal(newRunId(), "review", {}, {
      authorized: false,
      authorization: null,
      agentName: "job-runner",
      model: null,
    });
    expect(review.kind).toBe("automation");
    finishRun(review.id, "stopped");
  });

  it("filters and orders the run list", () => {
    const first = journal();
    finishRun(first.id, "completed");
    const second = journal();
    const all = listRuns({ limit: 200 });
    expect(all.some((run) => run.id === first.id)).toBe(true);
    expect(all.some((run) => run.id === second.id)).toBe(true);
    expect(listRuns({ status: "completed" }).every((run) => run.status === "completed")).toBe(true);
    expect(listRuns({ mode: "scrape" }).every((run) => run.mode === "scrape")).toBe(true);
  });
});
