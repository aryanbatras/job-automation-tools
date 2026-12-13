import { createHash } from "node:crypto";
import { dataPath, isoNow, readJson, StoreError, writeJsonAtomic } from "./store";

export interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

interface TemplateStore {
  version: 1;
  updatedAt: string;
  templates: EmailTemplate[];
}

const file = () => dataPath("email-templates.json");
const MAX_TEXT = 20_000;
const str = (value: unknown, max = 200) => String(value ?? "").trim().slice(0, max);

export const TEMPLATE_VARIABLES = [
  "role",
  "company",
  "greeting",
  "name",
  "email",
  "phone",
  "skills",
  "links",
  "current",
] as const;

const SEED_AT = new Date(0).toISOString();
const DEFAULT_TEMPLATES: EmailTemplate[] = [
  {
    id: "application-standard",
    name: "Standard application",
    subject: 'Application: {{role:"the role"}} at {{company:"your company"}}',
    body: [
      'Hi {{greeting:"there"}},',
      "",
      'I would like to apply for the {{role:"role"}} role.',
      "",
      "My resume is attached. You can reach me at {{email}}.",
      "",
      "Best regards,",
      "{{name}}",
      "",
      "{{links}}",
    ].join("\n"),
    createdAt: SEED_AT,
    updatedAt: SEED_AT,
  },
];

function load(): TemplateStore {
  const store = readJson<TemplateStore>(file(), { version: 1, updatedAt: SEED_AT, templates: [] });
  if (store.templates.length === 0) {
    store.templates = DEFAULT_TEMPLATES.map((template) => ({ ...template }));
    store.updatedAt = isoNow();
    writeJsonAtomic(file(), store);
  }
  return store;
}

function validate(subject: string, body: string) {
  if (!subject.trim()) throw new StoreError(422, "subject_required");
  if (!body.trim()) throw new StoreError(422, "body_required");
  if (subject.length > 200) throw new StoreError(413, "subject_too_long");
  if (body.length > MAX_TEXT) throw new StoreError(413, "body_too_long");
  if (/[\r\n]/.test(subject)) throw new StoreError(422, "header_injection");
}

export function listEmailTemplates(): EmailTemplate[] {
  return [...load().templates].sort((a, b) => a.name.localeCompare(b.name));
}

export function getEmailTemplate(id: string): EmailTemplate {
  const found = listEmailTemplates().find((template) => template.id === id);
  if (!found) throw new StoreError(404, "template_not_found");
  return found;
}

export function createEmailTemplate(input: Record<string, unknown>): EmailTemplate {
  const subject = str(input.subject, 200);
  const body = String(input.body ?? "").slice(0, MAX_TEXT);
  validate(subject, body);
  const now = isoNow();
  const template: EmailTemplate = {
    id: `tpl-${createHash("sha1").update(`${now}${Math.random()}`).digest("hex").slice(0, 12)}`,
    name: str(input.name, 120) || "Untitled template",
    subject,
    body,
    createdAt: now,
    updatedAt: now,
  };
  const store = load();
  store.templates = [...store.templates, template];
  store.updatedAt = now;
  writeJsonAtomic(file(), store);
  return template;
}

export function updateEmailTemplate(id: string, patch: Record<string, unknown>): EmailTemplate {
  const store = load();
  const existing = store.templates.find((template) => template.id === id);
  if (!existing) throw new StoreError(404, "template_not_found");
  const subject = patch.subject === undefined ? existing.subject : str(patch.subject, 200);
  const body = patch.body === undefined ? existing.body : String(patch.body).slice(0, MAX_TEXT);
  validate(subject, body);
  const next: EmailTemplate = {
    ...existing,
    name: patch.name === undefined ? existing.name : str(patch.name, 120) || existing.name,
    subject,
    body,
    updatedAt: isoNow(),
  };
  store.templates = store.templates.map((template) => (template.id === id ? next : template));
  store.updatedAt = next.updatedAt;
  writeJsonAtomic(file(), store);
  return next;
}

export function deleteEmailTemplate(id: string): EmailTemplate {
  const store = load();
  const existing = store.templates.find((template) => template.id === id);
  if (!existing) throw new StoreError(404, "template_not_found");
  if (store.templates.length <= 1) throw new StoreError(409, "template_required");
  store.templates = store.templates.filter((template) => template.id !== id);
  store.updatedAt = isoNow();
  writeJsonAtomic(file(), store);
  return existing;
}

// The renderer has no server imports, so the editor preview shares this one
// rule for defaults.
export { renderTemplate, unfilledPlaceholders } from "../render-template";
