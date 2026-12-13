import { execFile, spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { promisify } from "node:util";
import { dataPath, isoNow, readJson, root, StoreError, writeJsonAtomic } from "./store";
import { publishChange } from "./events";

const run = promisify(execFile);

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  at: string;
  model: string | null;
  error?: boolean;
}

export interface ChatActivity {
  at: string;
  tool: string;
  status: string;
  detail: string;
}

/** The turn in flight. The chat box polls this to show live work. */
export interface ChatDraft {
  text: string;
  activity: ChatActivity[];
  startedAt: string;
}

export interface ChatStore {
  version: 1;
  sessionId: string | null;
  // OpenCode pins a session to the model and the agent it started with, so a
  // change to either must start a new session.
  sessionModel: string | null;
  sessionTools: boolean | null;
  model: string | null;
  // Tools let the chat read files, run commands, and call the portal tools.
  tools: boolean;
  // Skills load the project skill files into the chat.
  skills: boolean;
  messages: ChatMessage[];
  draft: ChatDraft | null;
  updatedAt: string;
}

/** An OpenAI-compatible provider added from the chat composer. */
interface ProviderRecord {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  models: string[];
  addedAt: string;
}

export interface PublicProvider {
  id: string;
  name: string;
  baseUrl: string;
  models: string[];
  hasKey: boolean;
}

/** Free model that the chat box uses until a person picks another one. */
export const DEFAULT_CHAT_MODEL = "opencode/deepseek-v4.1-flash-free";

const file = () => dataPath("chat.json");
const providersFile = () => dataPath("chat-providers.json");
const EMPTY: ChatStore = {
  version: 1,
  sessionId: null,
  sessionModel: null,
  sessionTools: null,
  model: DEFAULT_CHAT_MODEL,
  tools: true,
  skills: true,
  messages: [],
  draft: null,
  updatedAt: new Date(0).toISOString(),
};
const MAX_MESSAGES = 200;
const TIMEOUT_MS = 300_000;

// One chat at a time keeps the shared OpenCode session consistent.
let busy = false;
let activeChild: ChildProcess | null = null;
let stoppedTurn = false;

export function readChat(): ChatStore {
  const stored = readJson<Partial<ChatStore>>(file(), {});
  return {
    ...EMPTY,
    ...stored,
    tools: stored.tools !== false,
    skills: stored.skills !== false,
    messages: Array.isArray(stored.messages) ? stored.messages.slice(-MAX_MESSAGES) : [],
    draft: stored.draft ?? null,
  };
}

function persist(store: ChatStore) {
  store.updatedAt = isoNow();
  store.messages = store.messages.slice(-MAX_MESSAGES);
  writeJsonAtomic(file(), store);
}

function storedProviders(): ProviderRecord[] {
  const stored = readJson<{ items?: ProviderRecord[] }>(providersFile(), {});
  return Array.isArray(stored.items) ? stored.items : [];
}

export function listProviders(): PublicProvider[] {
  return storedProviders().map(({ id, name, baseUrl, models, apiKey }) => ({
    id,
    name,
    baseUrl,
    models,
    hasKey: Boolean(apiKey),
  }));
}

/**
 * Writes the providers to the project OpenCode config. OpenCode merges this
 * file with the global one, so the MCP servers and the other settings stay.
 * The file is git-ignored because it holds the keys.
 */
function writeOpenCodeConfig() {
  const providers = storedProviders();
  const body: Record<string, unknown> = { $schema: "https://opencode.ai/config.json" };
  if (providers.length) {
    body.providers = Object.fromEntries(
      providers.map((provider) => [
        provider.id,
        {
          name: provider.name,
          package: "aisdk:@ai-sdk/openai-compatible",
          settings: { baseURL: provider.baseUrl, apiKey: provider.apiKey },
          models: Object.fromEntries(provider.models.map((model) => [model, { name: model }])),
        },
      ]),
    );
  }
  writeJsonAtomic(path.join(root, "opencode.json"), body);
  modelsCache = null;
}

export function addProvider(input: {
  name?: string;
  baseUrl?: string;
  apiKey?: string;
  models?: string;
}): PublicProvider[] {
  const name = String(input.name ?? "").trim().slice(0, 60);
  const baseUrl = String(input.baseUrl ?? "").trim().replace(/\/+$/, "").slice(0, 300);
  const apiKey = String(input.apiKey ?? "").trim().slice(0, 400);
  const models = String(input.models ?? "")
    .split(/[\s,]+/)
    .map((model) => model.trim())
    .filter(Boolean)
    .slice(0, 40);
  if (!name) throw new StoreError(400, "provider_name_required");
  if (!/^https?:\/\//i.test(baseUrl)) throw new StoreError(400, "provider_url_invalid");
  if (!apiKey) throw new StoreError(400, "provider_key_required");
  if (!models.length) throw new StoreError(400, "provider_models_required");

  const id = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24);
  if (!id) throw new StoreError(400, "provider_name_invalid");

  const items = storedProviders().filter((provider) => provider.id !== id);
  items.push({ id, name, baseUrl, apiKey, models, addedAt: isoNow() });
  writeJsonAtomic(providersFile(), { version: 1, items });
  writeOpenCodeConfig();
  publishChange("chat", "provider");
  return listProviders();
}

/** Reads the provider list without the keys. */
let modelsCache: { at: number; models: string[] } | null = null;

export async function listModels(): Promise<string[]> {
  if (modelsCache && Date.now() - modelsCache.at < 60_000) return modelsCache.models;
  let models: string[] = [];
  try {
    const { stdout } = await run("opencode", ["models"], { cwd: root, timeout: 20_000 });
    models = stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => /^[^/\s]+\/[^\s]+$/.test(line));
  } catch {
    models = [];
  }
  if (!models.length) models = [DEFAULT_CHAT_MODEL];
  modelsCache = { at: Date.now(), models };
  return models;
}

export function updateChatSettings(patch: { model?: string | null; tools?: boolean; skills?: boolean }): ChatStore {
  const store = readChat();
  if (patch.model !== undefined) {
    const model = String(patch.model ?? "").trim().slice(0, 120) || DEFAULT_CHAT_MODEL;
    if (model !== store.model) {
      store.model = model;
      // A pinned session keeps its old model, so start a new one on a change.
      store.sessionId = null;
      store.sessionModel = null;
      store.sessionTools = null;
    }
  }
  if (patch.tools !== undefined && patch.tools !== store.tools) {
    // The session pins its agent, so a tools change starts a new session.
    store.sessionId = null;
    store.sessionModel = null;
    store.sessionTools = null;
  }
  if (patch.tools !== undefined) store.tools = patch.tools === true;
  if (patch.skills !== undefined) store.skills = patch.skills === true;
  persist(store);
  publishChange("chat", "settings");
  return store;
}

/**
 * Runs one chat turn through OpenCode. Text is collected from the JSON event
 * stream and saved with the session id so the next turn keeps the context.
 */
export async function sendChat(input: {
  message: string;
  model?: string | null;
  tools?: boolean;
  skills?: boolean;
}): Promise<ChatStore> {
  const text = String(input.message ?? "").trim();
  if (!text) throw new StoreError(400, "message_required");
  if (text.length > 6000) throw new StoreError(413, "message_too_long");
  if (busy) throw new StoreError(409, "chat_busy");

  const store = readChat();
  if (input.tools !== undefined) store.tools = input.tools === true;
  if (input.skills !== undefined) store.skills = input.skills === true;
  const model = String(input.model ?? store.model ?? "").trim().slice(0, 120) || DEFAULT_CHAT_MODEL;
  const now = isoNow();
  store.model = model;
  // A saved session keeps its original model and agent. Drop it when either
  // one changes.
  if (store.sessionId && (store.sessionModel !== model || store.sessionTools !== store.tools)) {
    store.sessionId = null;
    store.sessionModel = null;
    store.sessionTools = null;
  }
  store.messages = [
    ...store.messages,
    { id: `msg-${randomUUID().slice(0, 8)}`, role: "user", text, at: now, model },
  ];
  store.draft = null;
  persist(store);
  publishChange("chat", "message");

  busy = true;
  stoppedTurn = false;
  const startedAt = isoNow();
  let draftText = "";
  const activity: ChatActivity[] = [];
  let lastWrite = 0;
  const flushDraft = (force = false) => {
    const nowMs = Date.now();
    if (!force && nowMs - lastWrite < 350) return;
    lastWrite = nowMs;
    const current = readChat();
    current.draft = { text: draftText, activity: activity.slice(-30), startedAt };
    persist(current);
    publishChange("chat", "draft");
  };

  try {
    const reply = await runOpenCode({
      prompt: promptFor(text, store.skills),
      agent: store.tools ? "portal-chat" : "portal-chat-plain",
      model,
      sessionId: store.sessionId,
      onProgress: (event) => {
        if (typeof event.text === "string") draftText = event.text;
        if (event.activity) activity.push(event.activity);
        flushDraft();
      },
    });
    if (reply.sessionId) {
      store.sessionId = reply.sessionId;
      store.sessionModel = model;
      store.sessionTools = store.tools;
    }
    const assistant: ChatMessage = {
      id: `msg-${randomUUID().slice(0, 8)}`,
      role: "assistant",
      text: reply.text || "The model returned an empty reply.",
      at: isoNow(),
      model,
      ...(reply.error ? { error: true } : {}),
    };
    const current = readChat();
    current.sessionId = store.sessionId;
    current.sessionModel = store.sessionModel;
    current.sessionTools = store.sessionTools;
    current.model = model;
    current.draft = null;
    current.messages = [...current.messages, assistant];
    persist(current);
    publishChange("chat", "message");
    return current;
  } finally {
    busy = false;
  }
}

/** Stops the turn in flight. The message keeps the text received so far. */
export function stopChat(): ChatStore {
  stoppedTurn = true;
  if (activeChild) {
    try {
      activeChild.kill("SIGTERM");
    } catch {
      // The turn already ended.
    }
  }
  return readChat();
}

export function resetChat(): ChatStore {
  if (busy) throw new StoreError(409, "chat_busy");
  const store: ChatStore = { ...EMPTY, updatedAt: isoNow() };
  persist(store);
  publishChange("chat", "reset");
  return store;
}

function promptFor(text: string, skills: boolean): string {
  const rule = skills
    ? "Skills are on. Read the skill files you need under .opencode/skills/ before you act."
    : "Skills are off. Do not read skill files under .opencode/skills/.";
  return `${rule}\n\n${text}`;
}

function runOpenCode(input: {
  prompt: string;
  agent: string;
  model: string | null;
  sessionId: string | null;
  onProgress?: (event: { text?: string; activity?: ChatActivity }) => void;
}): Promise<{ text: string; sessionId: string | null; error: boolean }> {
  return new Promise((resolve) => {
    const { prompt, agent, model, sessionId, onProgress } = input;
    const args = ["run", "--format", "json", "--agent", agent, "--auto"];
    if (model) args.push("--model", model);
    if (sessionId) args.push("--session", sessionId);
    args.push(prompt);

    let child: ChildProcess;
    try {
      child = spawn("opencode", args, {
        cwd: root,
        // OpenCode resolves the session location from PWD, not the process cwd.
        env: { ...process.env, NO_COLOR: "1", PWD: root, OLDPWD: root },
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch {
      resolve({ text: "OpenCode could not be started on this computer.", sessionId: null, error: true });
      return;
    }

    let buffer = "";
    let collected = "";
    let replySession = sessionId;
    let stderr = "";
    let failure = "";
    let settled = false;

    activeChild = child;

    const finish = (text: string, error: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (activeChild === child) activeChild = null;
      resolve({ text: text.trim().slice(0, 20_000), sessionId: replySession, error });
    };

    const timer = setTimeout(() => {
      try {
        child.kill("SIGTERM");
      } catch {
        // Already closed.
      }
      finish(collected, false);
    }, TIMEOUT_MS);
    timer.unref?.();

    const handleLine = (line: string) => {
      if (!line.trim()) return;
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(line) as Record<string, unknown>;
      } catch {
        return;
      }
      const session =
        payload.sessionID ??
        payload.sessionId ??
        payload.session_id ??
        (payload.session as { id?: string } | undefined)?.id;
      if (typeof session === "string" && session) replySession = session;
      const part = (payload.part ?? {}) as {
        text?: string;
        tool?: string;
        state?: { status?: string; error?: string; title?: string };
      };
      const type = String(payload.type ?? "");
      if (type === "error") {
        const info = payload.error as
          | { message?: string; type?: string; retryAfterMs?: number; status?: number }
          | string
          | undefined;
        const message = typeof info === "string" ? info : String(info?.message ?? info?.type ?? "model_error");
        const retryMs = typeof info === "object" && info?.retryAfterMs ? Number(info.retryAfterMs) : 0;
        const retry =
          retryMs > 0
            ? ` Try again in about ${Math.max(1, Math.ceil(retryMs / 3_600_000))} hours, or pick another model.`
            : "";
        failure = `${message.replace(/key|token|secret/gi, "credential")}${retry}`;
        return;
      }
      if (type === "tool_use") {
        const tool = String(part.tool ?? "tool").replace(/^mcp__[^_]+__/, "").replace(/[_-]+/g, " ");
        const status = String(part.state?.status ?? "").slice(0, 20);
        const detail = String(part.state?.error ?? part.state?.title ?? status)
          .replace(/\s+/g, " ")
          .slice(0, 160);
        onProgress?.({
          activity: { at: new Date().toISOString(), tool: tool.slice(0, 60), status, detail },
        });
        return;
      }
      if (type === "text" && typeof part.text === "string" && part.text) {
        // A text part repeats only when the agent restates it; skip an exact repeat.
        if (!collected.endsWith(part.text)) collected += `${collected ? "\n" : ""}${part.text}`;
        onProgress?.({ text: collected });
      }
    };

    child.stdout?.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      lines.forEach(handleLine);
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr = `${stderr}${chunk.toString("utf8")}`.slice(-2000);
    });
    child.on("error", () => finish("OpenCode could not be started on this computer.", true));
    child.on("close", () => {
      if (buffer.trim()) handleLine(buffer);
      if (collected.trim()) return finish(collected, false);
      if (stoppedTurn) return finish("Stopped by the user.", false);
      if (failure) return finish(failure, true);
      const hint = stderr.trim().split("\n").pop() ?? "";
      finish(
        hint
          ? `No reply from the model. ${hint.replace(/key|token|secret/gi, "credential")}`
          : "No reply from the model. Check that OpenCode and a model are configured.",
        true,
      );
    });
  });
}
