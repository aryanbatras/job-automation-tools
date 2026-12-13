import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { upsertJob } from "@/lib/server/jobs";
import { localDir, dataPath, root } from "@/lib/server/store";
import { createEmailTemplate, listEmailTemplates, renderTemplate } from "@/lib/server/email-templates";
import {
  approveEmailDraft,
  createEmailDraft,
  draftToEml,
  getEmailDraft,
  listEmailDrafts,
  prepareGmailSend,
  publicEmailConfig,
  recordGmailSent,
  saveEmailConfig,
  scrapeEmails,
  sendEmailDraft,
  updateEmailDraft,
} from "@/lib/server/email";
import { enqueueEmailSend, listEmailQueue } from "@/lib/server/email-queue";

const profile = {
  version: 1,
  identity: { legalName: "Smoke Tester", preferredName: "Smoke" },
  contact: { email: "smoke@example.com", phone: "+1 555 0100", location: "Remote" },
  links: { linkedin: { status: "answered", value: "https://linkedin.com/in/smoke" } },
  resume: { sourcePath: "", confirmed: false },
  skills: { status: "answered", items: ["TypeScript", "Node.js"] },
};

function job(notes: string) {
  return upsertJob({
    url: `https://jobs.example.com/roles/${Math.random().toString(36).slice(2)}`,
    title: "Acme is hiring Backend Engineer (Remote)",
    company: "Acme",
    notes,
    source: "whatsapp",
  }).job;
}

function clearTasks() {
  const dir = path.join(root, "email", "tasks");
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) fs.rmSync(path.join(dir, name), { force: true });
}

describe("email drafts", () => {
  beforeEach(() => {
    fs.mkdirSync(localDir, { recursive: true });
    fs.writeFileSync(path.join(localDir, "profile.json"), JSON.stringify(profile));
    fs.mkdirSync(path.join(root, "email"), { recursive: true });
    fs.writeFileSync(path.join(root, "email", "gmail-send.js"), "async (page, options) => ({ status: 'sent', verified: true });");
    fs.rmSync(dataPath("emails.json"), { force: true });
    fs.rmSync(dataPath("email.json"), { force: true });
    fs.rmSync(dataPath("email-templates.json"), { force: true });
    fs.rmSync(dataPath("email-queue.json"), { force: true });
    clearTasks();
  });

  it("fills the recipient, subject, and body from the job and profile", () => {
    const target = job("Apply: careers@acme.com");
    const draft = createEmailDraft({ jobId: target.id });
    expect(draft.to).toBe("careers@acme.com");
    expect(draft.bcc).toBe("");
    expect(draft.subject).toContain("Backend Engineer");
    expect(draft.body).toContain("Smoke");
    expect(draft.body).not.toContain("undefined");
    expect(listEmailDrafts()).toHaveLength(1);
  });

  it("refuses a draft with no recipient", () => {
    const target = job("Apply on the website");
    expect(() => createEmailDraft({ jobId: target.id })).toThrow(/recipient_missing/);
  });

  it("clears approval when the draft changes", () => {
    const target = job("careers@acme.com");
    const draft = createEmailDraft({ jobId: target.id });
    approveEmailDraft(draft.id);
    expect(getEmailDraft(draft.id).status).toBe("approved");
    updateEmailDraft(draft.id, { body: "Changed text" });
    expect(getEmailDraft(draft.id).status).toBe("draft");
    expect(getEmailDraft(draft.id).approvedAt).toBeNull();
  });

  it("clears approval when only the bcc changes", () => {
    const target = job("careers@acme.com");
    const draft = createEmailDraft({ jobId: target.id });
    approveEmailDraft(draft.id);
    const next = updateEmailDraft(draft.id, { bcc: "copy@acme.com" });
    expect(next.bcc).toBe("copy@acme.com");
    expect(next.status).toBe("draft");
    expect(next.approvedAt).toBeNull();
  });

  it("blocks sending without approval", async () => {
    const target = job("careers@acme.com");
    const draft = createEmailDraft({ jobId: target.id });
    await expect(sendEmailDraft(draft.id)).rejects.toMatchObject({ reason: "draft_not_approved" });
  });

  it("blocks sending an approved draft before the account is configured", async () => {
    const target = job("careers@acme.com");
    const draft = createEmailDraft({ jobId: target.id });
    approveEmailDraft(draft.id);
    await expect(sendEmailDraft(draft.id)).rejects.toMatchObject({ reason: "email_not_configured" });
  });

  it("never returns the stored password", () => {
    saveEmailConfig({ host: "smtp.example.com", port: 465, secure: true, user: "me@example.com", pass: "secret" });
    const config = publicEmailConfig();
    expect(config.hasPass).toBe(true);
    expect(JSON.stringify(config)).not.toContain("secret");
    expect("pass" in config).toBe(false);
  });

  it("saves a Gmail-only identity without SMTP", () => {
    const saved = saveEmailConfig({ smtpEnabled: false, fromName: "Smoke", fromEmail: "smoke@example.com" });
    expect(saved.smtpEnabled).toBe(false);
    expect(saved.configured).toBe(false);
    expect(saved.fromEmail).toBe("smoke@example.com");
  });

  it("keeps a missing template value visible", () => {
    expect(renderTemplate("Hi {{name}} at {{company}}", { name: "Smoke", company: "" })).toBe(
      "Hi Smoke at {{company}}",
    );
  });

  it("uses the default written in the template", () => {
    expect(renderTemplate('Hi {{greeting:"there"}},', { greeting: "" })).toBe("Hi there,");
    expect(renderTemplate('Hi {{greeting:"there"}},', { greeting: "Acme team" })).toBe("Hi Acme team,");
  });

  it("builds an eml with the resume and bcc embedded", () => {
    const pdf = path.join(localDir, "resume.pdf");
    fs.writeFileSync(pdf, Buffer.from("%PDF-1.4 smoke test"));
    const target = job("careers@acme.com");
    const draft = createEmailDraft({ jobId: target.id, bcc: "copy@acme.com" });
    const withFile = updateEmailDraft(draft.id, { attachment: pdf });
    const eml = draftToEml(withFile);
    expect(eml).toContain("To: careers@acme.com");
    expect(eml).toContain("Bcc: copy@acme.com");
    expect(eml).toContain("multipart/mixed");
    expect(eml).toContain('filename="resume.pdf"');
    expect(eml).toContain(Buffer.from("%PDF-1.4 smoke test").toString("base64").slice(0, 12));
  });

  it("scrapes addresses from mailto, bracketed, and plain text", () => {
    expect(
      scrapeEmails("Mail mailto:jobs@acme.com, or hr [at] acme [dot] com. Ignore test@example.com. Repeat jobs@acme.com."),
    ).toEqual(["jobs@acme.com", "hr@acme.com"]);
  });

  it("renders a custom template into the draft", () => {
    const template = createEmailTemplate({
      name: "Short",
      subject: "Application: {{role}} — {{company}}",
      body: "Hi {{greeting}},\n\n{{role}} at {{company}}.\n\n{{name}}",
    });
    expect(renderTemplate("{{role}}/{{company}}", { role: "Engineer", company: "Acme" })).toBe("Engineer/Acme");
    const target = job("Acme is hiring. careers@acme.com");
    const draft = createEmailDraft({ jobId: target.id, templateId: template.id });
    expect(draft.subject).toBe("Application: Backend Engineer — Acme");
    expect(draft.body).toContain("Hi Acme team,");
    expect(draft.body).toContain("Smoke");
    expect(listEmailTemplates().some((item) => item.id === template.id)).toBe(true);
  });

  it("keeps unresolved placeholders visible and blocks approval", () => {
    const target = job("careers@acme.com");
    const draft = createEmailDraft({ jobId: target.id, subject: "Hi {{unknown}}" });
    expect(draft.subject).toBe("Hi {{unknown}}");
    expect(() => approveEmailDraft(draft.id)).toThrow(/unresolved_placeholder/);
  });

  it("prepares the Gmail task only for an approved draft", () => {
    const target = job("careers@acme.com");
    const draft = createEmailDraft({ jobId: target.id });
    expect(() => prepareGmailSend(draft.id)).toThrow(/draft_not_approved/);
    approveEmailDraft(draft.id);
    const task = prepareGmailSend(draft.id);
    expect(task.filename.startsWith("email/tasks/")).toBe(true);
    const source = fs.readFileSync(path.join(root, task.filename), "utf8");
    expect(source).toContain("from email/gmail-send.js");
    expect(source).toContain(draft.id);
  });

  it("queues an approved draft once", () => {
    const target = job("careers@acme.com");
    const draft = createEmailDraft({ jobId: target.id });
    expect(() => enqueueEmailSend(draft.id)).toThrow(/draft_not_approved/);
    approveEmailDraft(draft.id);
    const first = enqueueEmailSend(draft.id);
    expect(first.status).toBe("queued");
    const second = enqueueEmailSend(draft.id);
    expect(second.id).toBe(first.id);
    expect(listEmailQueue()).toHaveLength(1);
  });

  it("records a verified Gmail send once", () => {
    const target = job("careers@acme.com");
    const draft = createEmailDraft({ jobId: target.id });
    expect(() => recordGmailSent(draft.id)).toThrow(/draft_not_approved/);
    approveEmailDraft(draft.id);
    const sent = recordGmailSent(draft.id);
    expect(sent.status).toBe("sent");
    expect(sent.sentAt).not.toBeNull();
    expect(() => recordGmailSent(draft.id)).toThrow(/draft_already_sent/);
  });
});
