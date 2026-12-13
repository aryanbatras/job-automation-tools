import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import { companyFromText, getJob, type Job } from "./jobs";
import { readProfile } from "./profile";
import { getEmailTemplate, renderTemplate } from "./email-templates";
import { dataPath, isoNow, readJson, root, StoreError, writeJsonAtomic } from "./store";

export interface EmailConfig {
  version: 1;
  smtpEnabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromName: string;
  fromEmail: string;
  updatedAt: string;
}

export type EmailStatus = "draft" | "approved" | "sent" | "failed";

export interface EmailDraft {
  id: string;
  jobId: string;
  to: string;
  bcc: string;
  subject: string;
  body: string;
  attachment: string | null;
  status: EmailStatus;
  contentHash: string | null;
  createdAt: string;
  approvedAt: string | null;
  sentAt: string | null;
  error: string | null;
  messageId: string | null;
}

interface EmailStore {
  version: 1;
  updatedAt: string;
  drafts: EmailDraft[];
}

const configFile = () => dataPath("email.json");
const storeFile = () => dataPath("emails.json");
const EMPTY: EmailStore = { version: 1, updatedAt: new Date(0).toISOString(), drafts: [] };

const EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const NO_NEWLINE = /[\r\n]/;
const MAX_BODY = 20_000;

const str = (value: unknown, max = 200) => String(value ?? "").trim().slice(0, max);

export function readEmailConfig(): EmailConfig | null {
  const stored = readJson<Partial<EmailConfig> | null>(configFile(), null);
  if (!stored) return null;
  const host = str(stored.host, 200);
  return {
    version: 1,
    smtpEnabled: stored.smtpEnabled === true || (stored.smtpEnabled === undefined && Boolean(host)),
    host,
    port: Number(stored.port) || 587,
    secure: stored.secure === true,
    user: str(stored.user, 200),
    pass: String(stored.pass ?? ""),
    fromName: str(stored.fromName, 120),
    fromEmail: str(stored.fromEmail, 200),
    updatedAt: stored.updatedAt ?? new Date(0).toISOString(),
  };
}

export function publicEmailConfig() {
  const config = readEmailConfig();
  if (!config) {
    return {
      configured: false,
      smtpEnabled: false,
      host: "",
      port: 587,
      secure: true,
      user: "",
      fromName: "",
      fromEmail: "",
      hasPass: false,
    };
  }
  return {
    configured: Boolean(config.host && config.user),
    smtpEnabled: config.smtpEnabled,
    host: config.host,
    port: config.port,
    secure: config.secure,
    user: config.user,
    fromName: config.fromName,
    fromEmail: config.fromEmail,
    hasPass: Boolean(config.pass),
  };
}

export function saveEmailConfig(input: Record<string, unknown>) {
  const existing = readEmailConfig();
  const smtpEnabled = input.smtpEnabled === true || (input.smtpEnabled === undefined && Boolean(input.host ?? existing?.host));
  const port = Number(input.port ?? existing?.port ?? 587);
  const user = str(input.user, 200);
  const fromEmail = str(input.fromEmail, 200) || user;
  if (user && !EMAIL.test(user)) throw new StoreError(422, "invalid_user");
  if (fromEmail && !EMAIL.test(fromEmail)) throw new StoreError(422, "invalid_from_email");
  if (smtpEnabled && !Number.isInteger(port)) throw new StoreError(422, "invalid_port");
  if (smtpEnabled && (port < 1 || port > 65_535)) throw new StoreError(422, "invalid_port");

  let host = str(input.host, 200);
  let pass = typeof input.pass === "string" ? input.pass : "";
  if (smtpEnabled) {
    if (!host) throw new StoreError(422, "host_required");
    pass = pass || (input.clearPass === true ? "" : (existing?.pass ?? ""));
    if (!pass) throw new StoreError(422, "password_required");
  } else {
    host = "";
    pass = "";
  }

  const config: EmailConfig = {
    version: 1,
    smtpEnabled,
    host,
    port,
    secure: input.secure !== false,
    user,
    pass,
    fromName: str(input.fromName, 120),
    fromEmail,
    updatedAt: isoNow(),
  };
  writeJsonAtomic(configFile(), config);
  return publicEmailConfig();
}

export function listEmailDrafts(): EmailDraft[] {
  return [...readJson<EmailStore>(storeFile(), { ...EMPTY }).drafts]
    .map((draft) => ({ ...draft, bcc: draft.bcc ?? "" }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getEmailDraft(id: string): EmailDraft {
  const found = listEmailDrafts().find((draft) => draft.id === id);
  if (!found) throw new StoreError(404, "draft_not_found");
  return found;
}

const BLOCKED_DOMAINS = /@(example|example\.org|domain|email|yourdomain|company)\.(com|org|net|io)$/i;

export function scrapeEmails(input: string): string[] {
  const text = String(input ?? "")
    .replace(/mailto:([^"'\s>]+)/gi, "$1")
    .replace(/\s*[\[(]\s*at\s*[\])]\s*/gi, "@")
    .replace(/\s*[\[(]\s*dot\s*[\])]\s*/gi, ".")
    .replace(/%40/gi, "@");
  const found = new Set<string>();
  for (const match of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
    const email = match[0].replace(/[.,;:)\]>]+$/, "").toLowerCase();
    if (!EMAIL.test(email) || BLOCKED_DOMAINS.test(email)) continue;
    found.add(email);
  }
  return [...found];
}

export function scrapeJobEmails(job: Job): string[] {
  return scrapeEmails(`${job.notes}\n${job.description}`);
}

export function findRecipient(job: Job): string {
  return scrapeJobEmails(job)[0] ?? "";
}

export function resumeAttachment(): { path: string | null; name: string } {
  const facts = profileFacts();
  const exists = Boolean(facts.resumePath) && fs.existsSync(facts.resumePath);
  return {
    path: exists ? facts.resumePath : null,
    name: facts.resumePath ? path.basename(facts.resumePath) : "",
  };
}

function profileFacts() {
  const profile = readProfile() as Record<string, any>;
  const identity = profile.identity ?? {};
  const contact = profile.contact ?? {};
  const links = profile.links ?? {};
  const rawSkills = Array.isArray(profile.skills?.items) ? profile.skills.items : [];
  const skills = rawSkills
    .flatMap((item: unknown) =>
      String(item)
        .replace(/^[^:]{2,40}:\s*/, "")
        .split(",")
        .map((part) => part.trim())
        .slice(0, 2),
    )
    .filter((item: string) => item.length > 1 && item.length <= 30)
    .slice(0, 4);
  const resume = profile.resume ?? {};
  const job = Array.isArray(profile.employment?.items) ? profile.employment.items[0] : null;
  const linkValues = ["linkedin", "github", "portfolio"]
    .map((key) => links[key]?.value)
    .filter((value: unknown): value is string => typeof value === "string" && /^https?:\/\//.test(value));
  const rawPath = typeof resume.sourcePath === "string" ? resume.sourcePath : "";
  const resumePath = rawPath ? (path.isAbsolute(rawPath) ? rawPath : path.join(root, rawPath)) : "";
  return {
    name: str(identity.preferredName || identity.legalName, 120),
    email: str(contact.email, 200),
    phone: str(contact.phone, 60),
    skills,
    links: linkValues.slice(0, 2),
    resumePath,
    current: job && job.title ? `${str(job.title, 80)}${job.company ? ` at ${str(job.company, 80)}` : ""}` : "",
  };
}

const clean = (value: string) => value.replace(/\s+/g, " ").trim();

function roleFrom(title: string, notes = ""): string {
  const roleLine = notes.match(/^\s*role\s*[:\-]\s*(.+)$/im)?.[1];
  if (roleLine) return clean(roleLine).slice(0, 90);
  let value = clean(title)
    .replace(/^.*?\b(is hiring|we'?re hiring|hiring:?|is looking for)\b\s*/i, "")
    .replace(/^[|\-\s:]+/, "")
    .split(/\.\s/)[0]
    .replace(/\s+at\s+[A-Za-z0-9][^,|]{1,40}$/, "")
    .split("(")[0]
    .replace(/[,;:\-–]\s*$/, "");
  value = clean(value);
  return (value || clean(title)).slice(0, 90);
}

function companyFrom(job: Job): string {
  if (clean(job.company)) return clean(job.company);
  return companyFromText(`${job.notes}\n${job.description}`);
}

export function draftEmail(
  job: Job,
  override: { to?: string; bcc?: string; subject?: string; body?: string; templateId?: string } = {},
) {
  const facts = profileFacts();
  const role = roleFrom(job.title, job.notes) || "{{role}}";
  const company = companyFrom(job) || "{{company}}";
  const recipient = override.to ?? findRecipient(job);
  const name = facts.name || "{{name}}";
  const email = facts.email || "{{email}}";
  const phone = facts.phone ? ` or ${facts.phone}` : "";
  const currentLine = facts.current ? ` I am currently a ${facts.current}.` : "";
  const skillLine = facts.skills.length > 0 ? ` I build with ${facts.skills.join(", ")}.` : "";
  const remoteLine = job.workplace === "remote" ? " I am available to start remotely." : "";
  let subject = override.subject ?? `Application: ${role}${company ? ` — ${company}` : ""}`;
  let body =
    override.body ??
    [
      `Hi ${company === "{{company}}" ? "there" : `${company} team`},`,
      "",
      `I would like to apply for the ${role} role.${currentLine}${skillLine}${remoteLine}`,
      "",
      `My resume is attached. You can reach me at ${email}${phone}.`,
      "",
      "Best regards,",
      name,
      ...(facts.links.length > 0 ? ["", ...facts.links] : []),
    ].join("\n");

  if (override.templateId) {
    const template = getEmailTemplate(override.templateId);
    const variables = {
      role,
      company,
      greeting: company === "{{company}}" ? "there" : `${company} team`,
      name,
      email,
      phone: facts.phone,
      skills: facts.skills.join(", "),
      links: facts.links.join("\n"),
      current: facts.current,
    };
    subject = renderTemplate(template.subject, variables)
      .replace(/\s*[—–-]\s*$/, "")
      .replace(/\s{2,}/g, " ")
      .trim();
    body = renderTemplate(template.body, variables);
  }

  return {
    to: recipient,
    bcc: override.bcc ?? "",
    subject: subject.slice(0, 200),
    body: body.slice(0, MAX_BODY),
    attachment: facts.resumePath && fs.existsSync(facts.resumePath) ? facts.resumePath : null,
  };
}

/**
 * A draft for an email found in a LinkedIn post. There is no job record, so
 * the job id is an outreach key. The template is the only body source.
 */
export function createOutreachDraft(input: {
  to: string;
  role?: string;
  company?: string;
  templateId: string;
}): EmailDraft {
  const to = str(input.to, 200).toLowerCase();
  if (!EMAIL.test(to)) throw new StoreError(422, "invalid_recipient");
  const template = getEmailTemplate(input.templateId);
  const facts = profileFacts();
  const role = str(input.role, 90) || "{{role}}";
  const company = str(input.company, 120) || "{{company}}";
  const variables = {
    role,
    company,
    greeting: company === "{{company}}" ? "there" : `${company} team`,
    name: facts.name,
    email: facts.email,
    phone: facts.phone,
    skills: facts.skills.join(", "),
    links: facts.links.join("\n"),
    current: facts.current,
  };
  const subject = renderTemplate(template.subject, variables)
    .replace(/\s*[—–-]\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  // A template line that is only an empty variable (for example {{links}})
  // is dropped, not left as a visible placeholder.
  const body = renderTemplate(template.body, variables)
    .split("\n")
    .filter((line) => !/^\s*\{\{[a-z][a-z0-9]*\}\}\s*$/i.test(line))
    .join("\n")
    .trim();
  validateDraft(to, "", subject, body);
  const now = isoNow();
  const store = readJson<EmailStore>(storeFile(), { ...EMPTY });
  const id = `mail-out-${createHash("sha1").update(`${to}|${template.id}`).digest("hex").slice(0, 12)}`;
  const existing = store.drafts.find((draft) => draft.id === id && draft.status !== "sent");
  const draft: EmailDraft = {
    id,
    jobId: `outreach-${createHash("sha1").update(to).digest("hex").slice(0, 12)}`,
    to,
    bcc: "",
    subject: subject.slice(0, 200),
    body: body.slice(0, MAX_BODY),
    attachment: facts.resumePath && fs.existsSync(facts.resumePath) ? facts.resumePath : null,
    status: "draft",
    contentHash: null,
    createdAt: existing?.createdAt ?? now,
    approvedAt: null,
    sentAt: null,
    error: null,
    messageId: null,
  };
  store.drafts = [draft, ...store.drafts.filter((item) => item.id !== id)];
  store.updatedAt = now;
  writeJsonAtomic(storeFile(), store);
  return draft;
}

export function previewOutreachEmail(templateId: string, row: { email: string; roles?: string[]; author?: string }) {
  const template = getEmailTemplate(templateId);
  const facts = profileFacts();
  const role = row.roles?.[0] ?? "{{role}}";
  const company = str(row.author, 120) || "{{company}}";
  const variables = {
    role,
    company,
    greeting: company ? `${company} team` : "there",
    name: facts.name,
    email: facts.email,
    phone: facts.phone,
    skills: facts.skills.join(", "),
    links: facts.links.join("\n"),
    current: facts.current,
  };
  return {
    to: row.email,
    subject: renderTemplate(template.subject, variables)
      .replace(/\s*[—–-]\s*$/, "")
      .replace(/\s{2,}/g, " ")
      .trim(),
    body: renderTemplate(template.body, variables),
  };
}

export function createEmailDraft(input: Record<string, unknown>): EmailDraft {
  const job = getJob(String(input.jobId ?? ""));
  const base = draftEmail(job, {
    to: input.to === undefined ? undefined : str(input.to, 200),
    bcc: input.bcc === undefined ? undefined : normalizeBcc(input.bcc),
    subject: input.subject === undefined ? undefined : str(input.subject, 200),
    body: input.body === undefined ? undefined : String(input.body).slice(0, MAX_BODY),
    templateId: input.templateId ? String(input.templateId) : undefined,
  });
  if (!base.to) throw new StoreError(422, "recipient_missing");
  validateDraft(base.to, base.bcc, base.subject, base.body, true);
  const now = isoNow();
  const store = readJson<EmailStore>(storeFile(), { ...EMPTY });
  const existing = store.drafts.find((draft) => draft.jobId === job.id && draft.status !== "sent");
  const draft: EmailDraft = {
    id: existing?.id ?? `mail-${createHash("sha1").update(job.id).digest("hex").slice(0, 12)}`,
    jobId: job.id,
    to: base.to,
    bcc: base.bcc,
    subject: base.subject,
    body: base.body,
    attachment: base.attachment,
    status: "draft",
    contentHash: null,
    createdAt: now,
    approvedAt: null,
    sentAt: null,
    error: null,
    messageId: null,
  };
  store.drafts = [draft, ...store.drafts.filter((item) => item.id !== draft.id)];
  store.updatedAt = now;
  writeJsonAtomic(storeFile(), store);
  return draft;
}

function normalizeBcc(value: unknown): string {
  const parts = String(value ?? "")
    .split(/[,;]/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length > 20) throw new StoreError(422, "too_many_bcc");
  for (const part of parts) if (!EMAIL.test(part)) throw new StoreError(422, "invalid_bcc");
  return parts.join(", ");
}

function validateDraft(to: string, bcc: string, subject: string, body: string, allowPlaceholders = false) {
  if (!EMAIL.test(to)) throw new StoreError(422, "invalid_recipient");
  if (NO_NEWLINE.test(to) || NO_NEWLINE.test(bcc) || NO_NEWLINE.test(subject)) {
    throw new StoreError(422, "header_injection");
  }
  if (bcc) normalizeBcc(bcc);
  if (!subject.trim()) throw new StoreError(422, "subject_required");
  if (!body.trim()) throw new StoreError(422, "body_required");
  if (body.length > MAX_BODY) throw new StoreError(413, "body_too_long");
  if (!allowPlaceholders && (/\{\{[^}]+\}\}/.test(subject) || /\{\{[^}]+\}\}/.test(body))) {
    throw new StoreError(422, "unresolved_placeholder");
  }
}

const contentHash = (draft: Pick<EmailDraft, "to" | "bcc" | "subject" | "body" | "attachment">) =>
  createHash("sha256")
    .update([draft.to, draft.bcc, draft.subject, draft.body, draft.attachment ?? ""].join("\n"))
    .digest("hex");

function saveDraft(draft: EmailDraft) {
  const store = readJson<EmailStore>(storeFile(), { ...EMPTY });
  store.drafts = store.drafts.map((item) => (item.id === draft.id ? draft : item));
  store.updatedAt = isoNow();
  writeJsonAtomic(storeFile(), store);
  return draft;
}

export function updateEmailDraft(id: string, patch: Record<string, unknown>): EmailDraft {
  const draft = getEmailDraft(id);
  if (draft.status === "sent") throw new StoreError(409, "draft_already_sent");
  const next: EmailDraft = {
    ...draft,
    to: patch.to === undefined ? draft.to : str(patch.to, 200),
    bcc: patch.bcc === undefined ? draft.bcc : normalizeBcc(patch.bcc),
    subject: patch.subject === undefined ? draft.subject : str(patch.subject, 200),
    body: patch.body === undefined ? draft.body : String(patch.body).slice(0, MAX_BODY),
    attachment:
      patch.attachment === undefined
        ? draft.attachment
        : patch.attachment === null || patch.attachment === ""
          ? null
          : str(patch.attachment, 400),
    status: "draft",
    contentHash: null,
    approvedAt: null,
    error: null,
  };
  validateDraft(next.to, next.bcc, next.subject, next.body, true);
  if (next.attachment && !fs.existsSync(next.attachment)) throw new StoreError(422, "attachment_missing");
  return saveDraft(next);
}

export function approveEmailDraft(id: string): EmailDraft {
  const draft = getEmailDraft(id);
  if (draft.status === "sent") throw new StoreError(409, "draft_already_sent");
  validateDraft(draft.to, draft.bcc, draft.subject, draft.body);
  if (draft.attachment && !fs.existsSync(draft.attachment)) throw new StoreError(422, "attachment_missing");
  return saveDraft({ ...draft, status: "approved", approvedAt: isoNow(), contentHash: contentHash(draft), error: null });
}

export function deleteEmailDraft(id: string): EmailDraft {
  const draft = getEmailDraft(id);
  if (draft.status === "sent") throw new StoreError(409, "draft_already_sent");
  const store = readJson<EmailStore>(storeFile(), { ...EMPTY });
  store.drafts = store.drafts.filter((item) => item.id !== id);
  store.updatedAt = isoNow();
  writeJsonAtomic(storeFile(), store);
  return draft;
}

export async function sendEmailDraft(id: string): Promise<EmailDraft> {
  const draft = getEmailDraft(id);
  if (draft.status === "sent") throw new StoreError(409, "draft_already_sent");
  if (!draft.approvedAt || draft.contentHash !== contentHash(draft)) throw new StoreError(409, "draft_not_approved");
  const config = readEmailConfig();
  if (!config || !config.host || !config.pass) throw new StoreError(422, "email_not_configured");
  if (draft.attachment && !fs.existsSync(draft.attachment)) throw new StoreError(422, "attachment_missing");

  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.user ? { user: config.user, pass: config.pass } : undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

  try {
    const info = await transport.sendMail({
      from: config.fromName ? `"${config.fromName}" <${config.fromEmail || config.user}>` : config.fromEmail || config.user,
      to: draft.to,
      bcc: draft.bcc || undefined,
      subject: draft.subject,
      text: draft.body,
      attachments: draft.attachment ? [{ filename: path.basename(draft.attachment), path: draft.attachment }] : [],
    });
    return saveDraft({
      ...draft,
      status: "sent",
      sentAt: isoNow(),
      messageId: info.messageId ? String(info.messageId) : null,
      error: null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "send_failed";
    saveDraft({ ...draft, status: "failed", approvedAt: null, contentHash: null, error: message.slice(0, 300) });
    throw new StoreError(502, "send_failed", { message: message.slice(0, 300) });
  } finally {
    transport.close();
  }
}

export function prepareGmailSend(id: string) {
  const draft = getEmailDraft(id);
  if (draft.status === "sent") throw new StoreError(409, "draft_already_sent");
  if (!draft.approvedAt || draft.contentHash !== contentHash(draft)) throw new StoreError(409, "draft_not_approved");
  if (draft.attachment && !fs.existsSync(draft.attachment)) throw new StoreError(422, "attachment_missing");
  const scriptPath = path.join(root, "email", "gmail-send.js");
  let source = "";
  try {
    source = fs.readFileSync(scriptPath, "utf8").trim().replace(/;\s*$/, "");
  } catch {
    throw new StoreError(500, "gmail_script_missing");
  }
  if (!/^async\s*\(/.test(source)) throw new StoreError(500, "gmail_script_invalid");

  const dir = path.join(root, "email", "tasks");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const name of fs.readdirSync(dir)) {
    const stale = path.join(dir, name);
    try {
      if (Date.now() - fs.statSync(stale).mtimeMs > 30 * 60_000) fs.rmSync(stale, { force: true });
    } catch {
      // A task in use stays.
    }
  }
  const filename = path.join("email", "tasks", `gmail-${safeName(draft.id)}-${randomUUID().slice(0, 8)}.js`);
  const options = {
    draftId: draft.id,
    to: draft.to,
    bcc: draft.bcc,
    subject: draft.subject,
    body: draft.body,
    attachments: draft.attachment
      ? [
          {
            name: path.basename(draft.attachment),
            mimeType: path.extname(draft.attachment).toLowerCase() === ".pdf" ? "application/pdf" : "application/octet-stream",
            data: fs.readFileSync(draft.attachment).toString("base64"),
          },
        ]
      : [],
  };
  fs.writeFileSync(
    path.join(root, filename),
    `// Generated by the portal from email/gmail-send.js. Do not edit.\nasync (page) => (${source})(page, ${JSON.stringify(options)})`,
    { mode: 0o600 },
  );
  return { status: "ready", task: "gmail", filename, draftId: draft.id, hasAttachment: Boolean(draft.attachment) };
}

export function recordGmailSent(id: string, input: Record<string, unknown> = {}): EmailDraft {
  const draft = getEmailDraft(id);
  if (draft.status === "sent") throw new StoreError(409, "draft_already_sent");
  if (!draft.approvedAt || draft.contentHash !== contentHash(draft)) throw new StoreError(409, "draft_not_approved");
  return saveDraft({
    ...draft,
    status: "sent",
    sentAt: isoNow(),
    messageId: str(input.messageId, 200) || "gmail-browser",
    error: null,
  });
}

const safeName = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "draft";

function encodeSubject(value: string) {
  return /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

export function draftToEml(draft: EmailDraft): string {
  const config = readEmailConfig();
  const from = config?.fromEmail || config?.user || "me@localhost";
  const lines = [
    `From: ${from}`,
    `To: ${draft.to}`,
    ...(draft.bcc ? [`Bcc: ${draft.bcc}`] : []),
    `Subject: ${encodeSubject(draft.subject)}`,
    `Date: ${new Date(draft.createdAt).toUTCString()}`,
    "MIME-Version: 1.0",
  ];
  if (!draft.attachment || !fs.existsSync(draft.attachment)) {
    lines.push('Content-Type: text/plain; charset="utf-8"', "Content-Transfer-Encoding: 8bit", "", draft.body);
    return lines.join("\r\n");
  }
  const boundary = `job-automate-${createHash("sha1").update(draft.body).digest("hex").slice(0, 12)}`;
  const file = fs.readFileSync(draft.attachment);
  const base64 = file.toString("base64").replace(/(.{76})/g, "$1\r\n");
  lines.push(
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="utf-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    draft.body,
    "",
    `--${boundary}`,
    `Content-Type: application/octet-stream; name="${path.basename(draft.attachment)}"`,
    "Content-Transfer-Encoding: base64",
    `Content-Disposition: attachment; filename="${path.basename(draft.attachment)}"`,
    "",
    base64,
    "",
    `--${boundary}--`,
    "",
  );
  return lines.join("\r\n");
}

export function buildDraftsZip(): { filename: string; data: Buffer } {
  const drafts = listEmailDrafts().filter((draft) => draft.status !== "sent");
  if (drafts.length === 0) throw new StoreError(404, "no_drafts");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "job-automate-email-"));
  try {
    const index: string[] = ["Application email drafts and resume attachment.", ""];
    drafts.forEach((draft, position) => {
      const name = `${String(position + 1).padStart(2, "0")}-${safeName(draft.to.split("@")[0])}-${safeName(draft.subject)}.eml`;
      fs.writeFileSync(path.join(dir, name), draftToEml(draft), { mode: 0o600 });
      if (draft.attachment && fs.existsSync(draft.attachment)) {
        fs.copyFileSync(draft.attachment, path.join(dir, path.basename(draft.attachment)));
      }
      index.push(`${name}`, `  to: ${draft.to}`, `  subject: ${draft.subject}`, "");
    });
    const resume = drafts.find((draft) => draft.attachment)?.attachment;
    index.push(
      "How to send",
      "1. Open each .eml in your mail app, check the recipient and body, then send.",
      "2. The resume file is included once; each .eml already embeds a copy as an attachment.",
      resume ? `3. Resume source: ${path.basename(resume)}` : "3. No resume file was attached.",
    );
    fs.writeFileSync(path.join(dir, "README.txt"), index.join("\n"), { mode: 0o600 });

    const zipPath = path.join(dir, "drafts.zip");
    execFileSync("/usr/bin/zip", ["-r", "-q", zipPath, "."], { cwd: dir, timeout: 30_000 });
    return {
      filename: `application-drafts-${isoNow().slice(0, 10)}.zip`,
      data: fs.readFileSync(zipPath),
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
