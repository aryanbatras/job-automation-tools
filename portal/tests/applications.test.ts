import { describe, expect, it } from "vitest";
import {
  appendApplications,
  applicationMetrics,
  blockingUnverified,
  getApplication,
  normalizeApplication,
  updateApplication,
} from "@/lib/server/applications";

describe("application records", () => {
  it("never keeps an answer value", () => {
    const record = normalizeApplication({
      id: "4000000100",
      job: "Engineer",
      company: "Acme",
      result: "needs_answers",
      questions: [{ label: "Expected salary", value: "secret-answer", reason: "no_entry" }],
      fields: [{ label: "Email", source: "profile.contact.email", status: "filled", required: true }],
    });
    expect(JSON.stringify(record)).not.toContain("secret-answer");
    expect(record.questions[0]).toEqual({ label: "Expected salary", type: undefined, reason: "no_entry", source: undefined });
    expect(record.fields?.[0]).toEqual({ label: "Email", source: "profile.contact.email", status: "filled", required: true });
  });

  it("defaults a LinkedIn record url from its job id", () => {
    expect(normalizeApplication({ id: "4000000101", result: "submitted" }).url).toBe(
      "https://www.linkedin.com/jobs/view/4000000101/",
    );
  });

  it("appends once and ignores a duplicate", () => {
    const input = { id: "4000000102", job: "A", company: "Acme", result: "submitted", when: "2026-01-01T10:00:00" };
    expect(appendApplications([input])).toHaveLength(1);
    expect(appendApplications([input])).toHaveLength(0);
    expect(getApplication("4000000102").result).toBe("submitted");
  });

  it("blocks new applications while a submission is unverified", () => {
    appendApplications([
      { id: "4000000103", job: "B", company: "Acme", result: "submission_unverified", when: "2026-01-02T10:00:00" },
    ]);
    expect(blockingUnverified()?.id).toBe("4000000103");
    updateApplication("4000000103", { result: "submitted", verifiedAt: "2026-01-02T11:00:00" });
    expect(blockingUnverified()).toBeNull();
  });

  it("counts verified submissions inside the last 24 hours", () => {
    appendApplications([
      {
        id: "4000000104",
        job: "C",
        company: "Acme",
        result: "submitted",
        when: new Date().toISOString(),
      },
    ]);
    const metrics = applicationMetrics();
    expect(metrics.submitted).toBeGreaterThanOrEqual(1);
    expect(metrics.appliedUnder24h).toBeGreaterThanOrEqual(1);
    expect(metrics.successRate).not.toBeNull();
  });
});
