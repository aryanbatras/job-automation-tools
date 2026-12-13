import { createHash } from "node:crypto";
import path from "node:path";
import { dataPath, isoNow, localDir, readJson, StoreError, text, writeJsonAtomic } from "./store";
import { companyFromText, findJobByUrl, upsertJob, type Job } from "./jobs";
import { listRuns, type WhatsAppMode } from "./runs";

export interface WaLink {
  url: string;
  label: string;
}

export interface WaMessage {
  id: string;
  channel: string;
  at: string;
  sender: string;
  text: string;
  links: WaLink[];
  jobRelated: boolean;
  promotedJobId: string | null;
  // The read that stored this message. Older messages have none.
  runId?: string | null;
}

export interface WaStore {
  version: 1;
  updatedAt: string;
  channel: string;
  channels: string[];
  capturedAt: string | null;
  messages: WaMessage[];
}

export interface WhatsAppDefaults {
  channels: string[];
  filters: string[];
  remoteOnly: boolean;
  linksOnly: boolean;
  mode: WhatsAppMode;
  sinceDays: number;
}

const file = () => dataPath("whatsapp.json");
const preferencesFile = () => path.join(localDir, "preferences.json");
const EMPTY: WaStore = {
  version: 1,
  updatedAt: new Date(0).toISOString(),
  channel: "",
  channels: [],
  capturedAt: null,
  messages: [],
};
const MAX_MESSAGES = 200;
const MAX_CHANNELS = 40;

const JOB_WORDS = /(hiring|job|role|position|opening|vacanc|apply|engineer|developer|designer|intern|salary|remote|onsite|hybrid)/i;
const REMOTE_WORDS = /\b(remote|wfh|work from home|work-from-home|anywhere|distributed)\b/i;

const JOB_HOSTS = [
  /(^|\.)linkedin\.com$/,
  /(^|\.)wellfound\.com$/,
  /(^|\.)angel\.co$/,
  /(^|\.)ashbyhq\.com$/,
  /(^|\.)greenhouse\.io$/,
  /(^|\.)lever\.co$/,
  /(^|\.)myworkdayjobs\.com$/,
  /(^|\.)workday\.com$/,
  /(^|\.)smartrecruiters\.com$/,
  /(^|\.)indeed\.com$/,
  /(^|\.)naukri\.com$/,
  /(^|\.)instahyre\.com$/,
  /(^|\.)freshteam\.com$/,
  /(^|\.)recruitee\.com$/,
  /(^|\.)breezy\.hr$/,
  /(^|\.)jobvite\.com$/,
  /(^|\.)icims\.com$/,
  /(^|\.)workable\.com$/,
  /(^|\.)applytojob\.com$/,
  /(^|\.)unstop\.com$/,
  /(^|\.)internshala\.com$/,
  /(^|\.)cutshort\.io$/,
  /(^|\.)rippling-ats\.com$/,
];

const JOB_PATH = /\/(jobs?|careers?|apply|hiring|vacanc(?:y|ies)|positions?)\b/i;
const REMOTE_NEGATED = /\bremote\b[^\n]{0,20}\b(office|onsite|on-site|hybrid|no)\b/i;

let orphansAssigned = false;

/**
 * New messages carry the id of the read that stored them. An older message has
 * none, so this pass gives it the earliest read that had ended when the message
 * was stored and that covered its channel. A link to a deleted run is cleared.
 * The pass runs once per process and writes only changes.
 */
function normalizeMessageRuns(store: WaStore): WaStore {
  if (orphansAssigned) return store;
  orphansAssigned = true;
  const runs = listRuns({ mode: "whatsapp", limit: 5000 }).sort((left, right) =>
    String(left.createdAt).localeCompare(String(right.createdAt)),
  );
  if (runs.length === 0) return store;

  const endOf = (run: { endedAt: string | null; updatedAt: string }) =>
    new Date(run.endedAt ?? run.updatedAt).getTime();
  const known = new Set(runs.map((run) => run.id));
  let changed = 0;

  for (const message of store.messages) {
    if (!message.runId) continue;
    if (known.has(message.runId)) continue;
    // The run is gone, so the link points at nothing.
    message.runId = null;
    changed += 1;
  }

  for (const message of store.messages) {
    if (message.runId) continue;
    const at = new Date(message.at).getTime();
    if (Number.isNaN(at)) continue;
    const run = runs.find((item) => {
      // A read can keep a message that arrived days before it started, so the
      // read must only have ended at or after the message.
      if (endOf(item) < at) return false;
      return item.config.channels.length === 0 || item.config.channels.includes(message.channel);
    });
    if (!run) continue;
    message.runId = run.id;
    changed += 1;
  }

  if (changed > 0) writeJsonAtomic(file(), store);
  return store;
}

export const readWhatsApp = (): WaStore => {
  const stored = readJson<Partial<WaStore>>(file(), {});
  return normalizeMessageRuns({
    ...EMPTY,
    ...stored,
    channels: Array.isArray(stored.channels) ? stored.channels.filter((item): item is string => typeof item === "string") : [],
    messages: Array.isArray(stored.messages) ? stored.messages : [],
  });
};

// Remote is a message signal, not an account preference: one line must say
// remote/wfh without negating it as office/onsite/hybrid.
export function messageIsRemote(value: string): boolean {
  return String(value ?? "")
    .split("\n")
    .some((line) => REMOTE_WORDS.test(line) && !REMOTE_NEGATED.test(line));
}

function stringList(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => String(item).trim()).filter((item) => item && item.length <= maxLength))].slice(0, maxItems);
}

export function readWhatsAppDefaults(): WhatsAppDefaults {
  const stored = readJson<{ whatsapp?: Record<string, unknown> }>(preferencesFile(), {});
  const whatsapp = stored.whatsapp ?? {};
  // One read pipeline. The old scan/collect/review modes are gone; a saved
  // value is ignored so the read always collects job links.
  const mode: WhatsAppMode = "collect";
  const sinceDays = Number(whatsapp.sinceDays);
  // Older saves joined several channels into one string. Split it back.
  const channels = (Array.isArray(whatsapp.channels) ? whatsapp.channels : []).flatMap((item) =>
    String(item).split(","),
  );
  return {
    channels: stringList(channels, 20, 80),
    filters: stringList(whatsapp.filters, 20, 40),
    remoteOnly: whatsapp.remoteOnly === true,
    linksOnly: whatsapp.linksOnly === true,
    mode,
    sinceDays: Number.isFinite(sinceDays) && sinceDays >= 0 ? Math.min(Math.round(sinceDays), 365) : 7,
  };
}

export function listWhatsAppChannels(store: WaStore = readWhatsApp()): string[] {
  const fromMessages = store.messages.map((message) => message.channel);
  // Older saves joined several names into one string. Split every entry back
  // into single channels, so one row never holds a list.
  const split = (values: string[]) =>
    values
      .flatMap((value) => String(value).split(","))
      // A row label can carry its unread badge. That is not a channel name.
      .map((value) => value.replace(/\s+\d+\s+unread(?:\s+messages?)?$/i, "").trim())
      .filter((value) => value && !/^\d+\s+unread\b/i.test(value));
  const all = [
    ...split(store.channels),
    ...split([store.channel]),
    ...split(fromMessages),
    ...split(readWhatsAppDefaults().channels),
  ];
  return [...new Set(all.filter(Boolean))].slice(0, MAX_CHANNELS);
}

function recordWhatsAppBatch(
  channel: string,
  messages: Record<string, unknown>[],
  discovered: string[] = [],
  runId: string | null = null,
): { store: WaStore; added: WaMessage[] } {
  if (!Array.isArray(messages)) throw new StoreError(422, "messages_required");
  if (messages.length > MAX_MESSAGES) throw new StoreError(413, "too_many_messages", { max: MAX_MESSAGES });
  const store = readWhatsApp();
  const existing = new Set(store.messages.map((message) => message.id));
  const added: WaMessage[] = [];

  for (const raw of messages.slice(0, MAX_MESSAGES)) {
    const body = String(raw.text ?? "").slice(0, 4000);
    const from = text(raw.channel, 120) || channel;
    const links = Array.isArray(raw.links)
      ? raw.links
          .map((link) => {
            const item = link as Record<string, unknown>;
            const url = String(item.url ?? "");
            return /^https?:\/\//i.test(url) ? { url: url.slice(0, 600), label: text(item.label, 120) } : null;
          })
          .filter((link): link is WaLink => Boolean(link))
          .slice(0, 10)
      : [];
    if (!links.length && !JOB_WORDS.test(body)) continue;
    const id = `wa-${createHash("sha1").update(`${from}|${raw.sender ?? ""}|${raw.at ?? ""}|${body}`).digest("hex").slice(0, 12)}`;
    if (existing.has(id)) continue;
    const parsedAt = new Date(String(raw.at ?? ""));
    existing.add(id);
    added.push({
      id,
      channel: from,
      at: Number.isNaN(parsedAt.getTime()) ? isoNow() : parsedAt.toISOString(),
      sender: text(raw.sender, 120),
      text: body,
      links,
      jobRelated: true,
      promotedJobId: null,
      runId,
    });
  }

  const channels = [...new Set([...added.map((message) => message.channel), store.channel].filter(Boolean))];
  const knownChannels = [...new Set([...stringList(discovered, MAX_CHANNELS, 120), ...(store.channels ?? []), ...channels])].slice(
    0,
    MAX_CHANNELS,
  );
  const next: WaStore = {
    version: 1,
    updatedAt: isoNow(),
    channel: channels.slice(0, 6).join(", ").slice(0, 120),
    channels: knownChannels,
    capturedAt: isoNow(),
    messages: [...added, ...store.messages].slice(0, MAX_MESSAGES),
  };
  writeJsonAtomic(file(), next);
  return { store: next, added };
}

export function recordWhatsAppMessages(
  channel: string,
  messages: Record<string, unknown>[],
  discovered: string[] = [],
  runId: string | null = null,
): WaStore {
  return recordWhatsAppBatch(channel, messages, discovered, runId).store;
}

/**
 * The messages one read stored. Only a message that names this run is listed.
 * A message with no run id belongs to no run, so no other run page shows it.
 */
export function messagesForRun(run: { id: string }): WaMessage[] {
  return readWhatsApp().messages.filter((message) => message.runId === run.id);
}

function isJobLink(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (/(^|\.)linkedin\.com$/.test(parsed.hostname)) return parsed.pathname.startsWith("/jobs");
    if (JOB_HOSTS.some((pattern) => pattern.test(parsed.hostname))) return true;
    return JOB_PATH.test(parsed.pathname);
  } catch {
    return false;
  }
}

function titleFrom(textValue: string): string {
  const lines = textValue
    .split("\n")
    .map((item) => item.replace(/https?:\/\/\S+/g, "").replace(/[*_~`]/g, "").trim())
    .filter((item) => item.length > 2);
  const role = lines.find((line) => /^role\s*[:\-]/i.test(line));
  if (role) return role.replace(/^role\s*[:\-]\s*/i, "").slice(0, 140);
  const hiring = lines.find((line) => /\b(hiring|opening|vacanc|opportunit)/i.test(line));
  const line = hiring ?? lines[0] ?? "Job from WhatsApp";
  const sentence = line.split(/(?<=\.)\s+/)[0];
  return sentence.slice(0, 140);
}

// shortcut: one job per message, first job link only. Upgrade if channels post multi-job digests.
// A job that is already open in the tracker is linked, not added again. An
// archived job is not a duplicate: re-reading it brings it back to discovered.
function collect(messages: WaMessage[], runId: string | null): { jobs: Job[]; duplicates: number } {
  const jobs: Job[] = [];
  const seenUrls = new Set<string>();
  let duplicates = 0;
  for (const message of messages) {
    if (message.promotedJobId) continue;
    const link = message.links.find((item) => isJobLink(item.url));
    if (!link) continue;
    const key = link.url.split("#")[0].replace(/\/$/, "").toLowerCase();
    if (seenUrls.has(key)) continue;
    seenUrls.add(key);
    const existing = findJobByUrl(link.url);
    if (existing && !existing.archivedAt) {
      markPromoted(message.id, existing.id);
      duplicates += 1;
      continue;
    }
    const remote = messageIsRemote(`${message.text} ${link.url}`);
    const { job } = upsertJob({
      url: link.url,
      title: titleFrom(message.text),
      company: companyFromText(message.text),
      location: remote ? "Remote" : "",
      workplace: remote ? "remote" : "unknown",
      description: message.text,
      notes: `From WhatsApp (${message.channel || "channel"}): ${message.text.slice(0, 500)}`,
      source: "whatsapp",
      status: "discovered",
      archivedAt: null,
      runId,
    });
    markPromoted(message.id, job.id);
    jobs.push(job);
  }
  return { jobs, duplicates };
}

export function ingestWhatsApp(
  channel: string,
  messages: Record<string, unknown>[],
  discovered: string[] = [],
  runId: string | null = null,
) {
  const { store, added } = recordWhatsAppBatch(channel, messages, discovered, runId);
  const { jobs, duplicates } = collect(added, runId);
  return { store, added, jobs, duplicates };
}

export function getMessage(id: string): WaMessage {
  const found = readWhatsApp().messages.find((message) => message.id === id);
  if (!found) throw new StoreError(404, "message_not_found");
  return found;
}

export function markPromoted(id: string, jobId: string) {
  const store = readWhatsApp();
  store.messages = store.messages.map((message) => (message.id === id ? { ...message, promotedJobId: jobId } : message));
  store.updatedAt = isoNow();
  writeJsonAtomic(file(), store);
  return store;
}
