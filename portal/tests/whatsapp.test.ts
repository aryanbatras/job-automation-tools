import { describe, expect, it } from "vitest";
import { ingestWhatsApp, markPromoted, readWhatsApp, recordWhatsAppMessages } from "@/lib/server/whatsapp";

describe("whatsapp ingestion", () => {
  it("drops chatter with no job signal and no link", () => {
    const store = recordWhatsAppMessages("Hiring", [
      { sender: "A", text: "see you at dinner", at: "2026-01-01T10:00:00Z", links: [] },
    ]);
    expect(store.messages).toHaveLength(0);
  });

  it("keeps a hiring message and a bare link", () => {
    const store = recordWhatsAppMessages("Hiring", [
      { sender: "A", text: "we are hiring a backend engineer", at: "2026-01-01T10:00:00Z" },
      {
        sender: "B",
        text: "open this",
        at: "2026-01-01T10:01:00Z",
        links: [{ url: "https://example.com/jobs/1", label: "Role" }],
      },
      { sender: "C", text: "lunch?", at: "2026-01-01T10:02:00Z", links: [{ url: "javascript:alert(1)" }] },
    ]);
    expect(store.messages).toHaveLength(2);
    expect(store.messages.some((message) => message.text === "lunch?")).toBe(false);
    expect(store.messages.every((message) => message.links.every((link) => link.url.startsWith("https://")))).toBe(true);
  });

  it("is idempotent for the same channel, sender, time, and text", () => {
    const input = { sender: "A", text: "hiring a designer", at: "2026-02-02T10:00:00Z" };
    recordWhatsAppMessages("Hiring", [input]);
    const before = readWhatsApp().messages.length;
    recordWhatsAppMessages("Hiring", [input]);
    expect(readWhatsApp().messages.length).toBe(before);
  });

  it("marks a promoted message so it is not offered twice", () => {
    const store = recordWhatsAppMessages("Hiring", [
      { sender: "D", text: "hiring", at: "2026-03-03T10:00:00Z", links: [{ url: "https://example.com/jobs/2" }] },
    ]);
    const message = store.messages[0];
    markPromoted(message.id, "manual-example-com-abc123");
    expect(readWhatsApp().messages.find((item) => item.id === message.id)?.promotedJobId).toBe("manual-example-com-abc123");
  });

  it("collects a job from a job link and marks the message", () => {
    const url = "https://www.linkedin.com/jobs/view/4242424242/";
    const result = ingestWhatsApp("Remote Jobs", [
      {
        sender: "E",
        channel: "Remote Jobs",
        text: "Remote frontend engineer at Acme",
        at: "2026-04-04T10:00:00Z",
        links: [{ url, label: "Apply" }],
      },
    ]);
    expect(result.jobs).toHaveLength(1);
    expect(result.jobs[0].source).toBe("whatsapp");
    expect(result.jobs[0].workplace).toBe("remote");
    const stored = readWhatsApp().messages.find((message) => message.text.includes("frontend"));
    expect(stored?.promotedJobId).toBe(result.jobs[0].id);
  });

  it("remembers discovered channels without a message in them", () => {
    const store = recordWhatsAppMessages("Read one", [], ["Read one", "Empty but known"]);
    expect(store.channels).toContain("Read one");
    expect(store.channels).toContain("Empty but known");
  });

  it("does not call a remote-office line remote", () => {
    const result = ingestWhatsApp("Hiring", [
      {
        sender: "R",
        channel: "Hiring",
        text: "Backend engineer. Remote Type - Office, Bengaluru.",
        at: "2026-04-05T10:00:00Z",
        links: [{ url: "https://example.com/jobs/3", label: "" }],
      },
    ]);
    expect(result.jobs).toHaveLength(1);
    expect(result.jobs[0].workplace).toBe("unknown");
  });

  it("accepts a jobs path on another host and rejects a LinkedIn post", () => {
    const result = ingestWhatsApp("Remote Jobs", [
      {
        sender: "F",
        channel: "Remote Jobs",
        text: "Remote associate engineer at Coaldev",
        at: "2026-05-05T10:00:00Z",
        links: [{ url: "https://coaldev.freshteam.com/jobs/2oWXZpLHuZHG/associate-software-engineer-remote", label: "" }],
      },
      {
        sender: "G",
        channel: "Remote Jobs",
        text: "Remote intern role announcement",
        at: "2026-05-05T10:01:00Z",
        links: [{ url: "https://www.linkedin.com/posts/someone_intern-share-1/", label: "" }],
      },
    ]);
    expect(result.jobs).toHaveLength(1);
    expect(result.jobs[0].url).toContain("freshteam.com/jobs");
  });
});
