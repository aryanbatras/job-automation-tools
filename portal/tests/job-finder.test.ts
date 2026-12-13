import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  canStartEmailRun,
  commaList,
  extractEmails,
  extractRoles,
  classifyPost,
  finderView,
  queueFinderRows,
  readFinderStore,
  recordPosts,
  type FinderRow,
} from "@/lib/server/job-finder";
import { localDir, root } from "@/lib/server/store";
import { createRunJournal, finishRun } from "@/lib/server/runs";
import { newRunId } from "@/lib/server/store";
import { listCursors } from "@/lib/server/cursors";
import { listEmailDrafts } from "@/lib/server/email";
import { startRun } from "@/lib/server/runner";
import { queueFinderRows as queue } from "@/lib/server/job-finder";

// A drafts run reads the confirmed profile facts for the template variables.
fs.writeFileSync(
  path.join(localDir, "profile.json"),
  JSON.stringify({
    version: 1,
    onboarding: { confirmed: true },
    identity: { legalName: "Test Person", preferredName: "Test" },
    contact: { email: "test@acme.dev", phone: "+1 555 0100" },
    resume: {},
    links: {},
    employment: { items: [{ title: "Developer", company: "Acme" }] },
    skills: { items: ["React", "Node"] },
  }),
);

const post = (overrides: Partial<Parameters<typeof classifyPost>[0]> = {}) => ({
  url: "https://www.linkedin.com/feed/update/urn:li:activity:5000000000000000001/",
  author: "Acme Talent",
  ageText: "2d",
  ageDays: 2,
  text: "Hiring a React developer. Remote. Send your resume to Priya@Acme.IO",
  ...overrides,
});

describe("post extraction", () => {
  it("reads plain, mixed-case, and at/dot addresses once", () => {
    expect(extractEmails("Mail Priya@Acme.IO or jobs (at) acme (dot) io")).toEqual([
      "priya@acme.io",
      "jobs@acme.io",
    ]);
    expect(extractEmails("Priya@Acme.IO and priya@acme.io")).toEqual(["priya@acme.io"]);
    expect(extractEmails("noreply@acme.io example@example.com")).toEqual([]);
  });

  it("reads roles from the keyword table and an explicit role line", () => {
    expect(extractRoles("We need a React frontend engineer, remote.")).toEqual(["React", "Frontend", "Remote"]);
    expect(extractRoles("Role: Senior Backend Engineer\nPython and Node")).toContain("Senior Backend Engineer");
    expect(extractRoles("A generic post")).toEqual([]);
  });

  it("drops expired, excluded, and email-less posts with a reason", () => {
    const [old] = classifyPost(post({ ageDays: 30 }), { sinceDays: 7 });
    expect(old.verdict).toBe("drop");
    expect(old.reasons).toContain("older than 7 days");

    const [excluded] = classifyPost(post({ text: "Hiring a senior React developer. jobs@acme.io" }), {}); 
    expect(excluded.verdict).toBe("drop");
    expect(excluded.reasons.some((reason) => reason.includes("senior"))).toBe(true);

    const [noEmail] = classifyPost(post({ text: "Hiring a React developer, apply on site." }), {});
    expect(noEmail.verdict).toBe("drop");
    expect(noEmail.reasons).toContain("no email");

    const [kept] = classifyPost(post(), {});
    expect(kept.verdict).toBe("keep");
    expect(kept.roles).toContain("React");
  });
});

describe("job finder store", () => {
  it("writes the markdown, merges an email from two posts, and reports the copy list", () => {
    const result = recordPosts({
      keyword: "react developer",
      sinceDays: 7,
      limit: 80,
      posts: [
        post(),
        post({
          url: "https://www.linkedin.com/feed/update/urn:li:activity:5000000000000000002/",
          text: "Frontend role, Node needed. priya@acme.io",
        }),
        post({ text: "Hiring a senior engineer, jobs2@acme.io" }),
      ],
    });
    expect(result.posts).toBe(3);
    expect(result.markdown).toMatch(/^linkedin\/content\/local\/posts\/\d{4}-\d{2}-\d{2}-react-developer\.md$/);
    expect(fs.existsSync(path.join(root, result.markdown))).toBe(true);
    expect(fs.readFileSync(path.join(root, result.markdown), "utf8")).toContain("LinkedIn posts: react developer");

    const view = finderView();
    const priya = view.kept.find((row) => row.email === "priya@acme.io");
    expect(priya).toBeTruthy();
    expect(priya?.roles).toEqual(expect.arrayContaining(["React", "Frontend", "Node"]));
    expect(view.dropped.some((row) => row.reasons.some((reason) => reason.includes("senior")))).toBe(true);
    expect(view.commaSeparated).toBe("priya@acme.io");
    expect(commaList(view.kept)).toBe(view.commaSeparated);
    const [cursor] = listCursors().filter((item) => item.source === "linkedin-posts");
    expect(cursor?.keyword).toBe("react developer");
  });

  it("rejects a post list over the limit", () => {
    expect(() => recordPosts({ keyword: "x", limit: 2, posts: [post(), post(), post()] })).toThrow(/posts_over_limit/);
  });

  it("gates the email run on a queued email and a template", () => {
    expect(canStartEmailRun(0, "application-standard")).toBe(false);
    expect(canStartEmailRun(2, null)).toBe(false);
    expect(canStartEmailRun(2, "application-standard")).toBe(true);
  });

  it("queues only kept rows", () => {
    recordPosts({ keyword: "react developer", sinceDays: 7, posts: [post(), post({ text: "Hiring a senior dev. senior@acme.io" })] });
    const result = queue();
    expect(result.queued).toBeGreaterThan(0);
    expect(readFinderStore().rows.every((row: FinderRow) => row.verdict === "drop" || row.queuedAt)).toBe(true);
  });
});

describe("email sender run", () => {
  it("creates one draft per queued email and waits for approval", async () => {
    recordPosts({ keyword: "react developer", sinceDays: 7, posts: [post()] });
    queueFinderRows();
    const run = await startRun({ mode: "email-send", templateId: "application-standard" });
    expect(run.status).toBe("awaiting_approval");
    expect(run.kind).toBe("email");
    expect(run.results.length).toBeGreaterThan(0);
    expect(listEmailDrafts().some((draft) => draft.id === run.results[0].draftId)).toBe(true);
    finishRun(run.id, "stopped");
  });

  it("refuses a job id and a missing template", async () => {
    recordPosts({ keyword: "react developer", sinceDays: 7, posts: [post()] });
    queueFinderRows();
    await expect(startRun({ mode: "email-send", templateId: "application-standard", jobId: "linkedin-1" })).rejects.toThrow(
      /email_run_cannot_open_job/,
    );
    await expect(startRun({ mode: "email-send", templateId: "missing" })).rejects.toThrow(/template_not_found/);
  });

  it("refuses when nothing is queued", async () => {
    const finder = path.join(root, "portal", "data", "job-finder.json");
    fs.rmSync(finder, { force: true });
    await expect(startRun({ mode: "email-send", templateId: "application-standard" })).rejects.toThrow(/no_recipients/);
  });
});

describe("posts run", () => {
  it("has the scraper kind and refuses an application target", async () => {
    const run = createRunJournal(
      newRunId(),
      "posts",
      { keywords: ["react developer"], maxPosts: 80, sinceDays: 7 },
      { authorized: false, authorization: null, agentName: "job-runner", model: null },
    );
    expect(run.kind).toBe("scraper");
    finishRun(run.id, "stopped");
    await expect(
      startRun({ mode: "posts", keywords: ["react developer"], applicationId: "app-1" }),
    ).rejects.toThrow(/scraper_cannot_apply/);
  });

  it("rejects a post limit over 100", async () => {
    await expect(
      startRun({ mode: "posts", keywords: ["react developer"], maxPosts: 101 }),
    ).rejects.toThrow(/posts_over_limit/);
  });
});

// Keep the posts dump out of the real local folder in this test run.
it("used the throwaway test root", () => {
  expect(localDir).toContain("job-portal-test-");
});
