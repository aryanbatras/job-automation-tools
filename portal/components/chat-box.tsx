"use client";

import * as React from "react";
import { toast } from "sonner";
import { BookOpen, Check, ChevronDown, PlayCircle, Send, Square, SquarePen, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { apiGet, apiSend } from "@/lib/client/api";
import { cn } from "@/lib/utils";

interface Message {
  id: string;
  role: "user" | "assistant";
  text: string;
  at: string;
  error?: boolean;
}

interface ChatDraft {
  text: string;
  activity: { at: string; tool: string; status: string; detail: string }[];
  startedAt: string;
}

interface Provider {
  id: string;
  name: string;
  baseUrl: string;
  models: string[];
  hasKey: boolean;
}

const TOOLS = [
  { name: "Files", note: "Read and search files on this computer." },
  { name: "Commands", note: "Run safe shell commands in this project." },
  { name: "Web", note: "Open a page and search the web." },
  { name: "Skills", note: "Use the reviewed job-application workflow." },
  { name: "Job automation", note: "Read jobs, runs, and the tracker." },
];

const SKILLS = [
  { name: "Job application", note: "Read one job, check the profile, and prepare an application." },
];

function shortModel(model: string) {
  const [provider, ...rest] = model.split("/");
  return rest.length ? `${rest.join("/")}` : provider;
}

function groupModels(models: string[], modelProvider?: string) {
  const groups = new Map<string, string[]>();
  for (const model of models) {
    const [provider] = model.split("/");
    const list = groups.get(provider) ?? [];
    list.push(model);
    groups.set(provider, list);
  }
  // The selected model's provider comes first so the current choice is near.
  return [...groups.entries()].sort((a, b) => {
    const current = modelProvider ?? "";
    return Number(b[0] === current) - Number(a[0] === current);
  });
}

export function ChatBox({
  initialMessages,
  initialModel,
  initialTools,
  initialSkills,
  sessionId,
  compact = false,
  runPanel,
}: {
  initialMessages: Message[];
  initialModel: string;
  initialTools: boolean;
  initialSkills: boolean;
  sessionId: string | null;
  compact?: boolean;
  runPanel?: React.ReactNode;
}) {
  const [messages, setMessages] = React.useState<Message[]>(initialMessages);
  const [model, setModel] = React.useState(initialModel);
  const [models, setModels] = React.useState<string[]>([initialModel]);
  const [tools, setTools] = React.useState(initialTools);
  const [skills, setSkills] = React.useState(initialSkills);
  const [session, setSession] = React.useState(sessionId);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [adding, setAdding] = React.useState(false);
  const [draft, setDraft] = React.useState<ChatDraft | null>(null);
  // Runs stay out of the conversation until the person asks for them.
  const [showRuns, setShowRuns] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    void apiGet<{ models: string[] }>("/api/chat/models")
      .then((body) => {
        if (active && Array.isArray(body.models) && body.models.length) setModels(body.models);
      })
      .catch(() => {
        // The current model still works when the list does not load.
      });
    return () => {
      active = false;
    };
  }, []);

  // The turn in flight writes its partial text and tool calls to the store.
  React.useEffect(() => {
    if (!busy) {
      setDraft(null);
      return;
    }
    const timer = setInterval(() => {
      void apiGet<{ chat: { draft: ChatDraft | null } }>("/api/chat")
        .then((body) => setDraft(body.chat.draft))
        .catch(() => {
          // The next poll can succeed.
        });
    }, 900);
    return () => clearInterval(timer);
  }, [busy]);

  async function stopTurn() {
    try {
      await apiSend("/api/chat", "POST", { stop: true });
      setDraft(null);
      setBusy(false);
      toast.message("Stopped. Your message and the text so far are kept.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not stop the chat");
    }
  }

  async function saveSettings(patch: { model?: string; tools?: boolean; skills?: boolean }) {
    try {
      const { chat } = await apiSend<{ chat: { sessionId: string | null } }>("/api/chat", "POST", {
        settings: patch,
      });
      setSession(chat.sessionId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not save the setting");
    }
  }

  function pickModel(next: string) {
    setModel(next);
    void saveSettings({ model: next });
  }

  function toggleTools() {
    const next = !tools;
    setTools(next);
    void saveSettings({ tools: next });
  }

  function toggleSkills() {
    const next = !skills;
    setSkills(next);
    void saveSettings({ skills: next });
  }

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setText("");
    setMessages((current) => [
      ...current,
      { id: `local-${Date.now()}`, role: "user", text: message, at: new Date().toISOString() },
    ]);
    try {
      const { chat } = await apiSend<{ chat: { messages: Message[]; sessionId: string | null } }>(
        "/api/chat",
        "POST",
        { message, model: model.trim() || null, tools, skills },
      );
      setMessages(chat.messages);
      setSession(chat.sessionId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "The chat did not start");
    } finally {
      setBusy(false);
    }
  }

  async function startNewChat() {
    if (busy) return;
    try {
      const { chat } = await apiSend<{ chat: { messages: Message[]; sessionId: string | null } }>(
        "/api/chat",
        "POST",
        { reset: true },
      );
      setMessages(chat.messages);
      setSession(chat.sessionId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not reset the chat");
    }
  }

  const groups = groupModels(models, model.split("/")[0]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {!compact && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={startNewChat}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-caption text-white/80 hover:bg-white/20 hover:text-white"
          >
            <SquarePen className="size-3.5" aria-hidden="true" />
            New chat
          </button>
        </div>
      )}
      <div
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain pr-1 pb-1"
      >
        {messages.length === 0 ? (
          <p className="px-1 py-6 text-center text-title text-muted-foreground">
            Ask a question, or say what to do.
          </p>
        ) : (
          messages.map((message) => (
            <div
              key={message.id}
              className={
                message.role === "user"
                  ? "ml-auto max-w-[92%] rounded-3xl bg-accent px-4 py-2.5 text-label text-accent-foreground sm:max-w-[78%]"
                  : message.error
                    ? "max-w-[92%] rounded-3xl bg-[var(--bad-soft)] px-4 py-2.5 text-label text-[var(--bad-ink)] sm:max-w-[78%]"
                    : "max-w-[92%] rounded-3xl bg-card px-4 py-2.5 text-label sm:max-w-[78%]"
              }
            >
              <p className="whitespace-pre-wrap break-words">{message.text}</p>
            </div>
          ))
        )}
        {busy && (
          <div className="max-w-[92%] space-y-1.5 rounded-3xl bg-card px-4 py-2.5 text-label sm:max-w-[78%]">
            {draft?.text ? (
              <p className="whitespace-pre-wrap break-words">{draft.text}</p>
            ) : (
              <p className="text-muted-foreground">Working…</p>
            )}
            {draft?.activity.length ? (
              <ol className="space-y-0.5 border-t border-white/10 pt-1.5">
                {draft.activity.slice(-5).map((item, index) => (
                  <li key={`${item.at}-${index}`} className="flex gap-1.5 font-mono text-micro text-muted-foreground">
                    <span className="shrink-0 opacity-70">{item.status || "ran"}</span>
                    <span className="min-w-0 truncate">{item.tool}</span>
                    <span className="min-w-0 truncate opacity-60">{item.detail}</span>
                  </li>
                ))}
              </ol>
            ) : null}
          </div>
        )}
      </div>

      {runPanel && (
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => setShowRuns((value) => !value)}
            aria-expanded={showRuns}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1 text-caption text-white/70 hover:bg-white/10 hover:text-white"
          >
            <PlayCircle className="size-3.5" aria-hidden="true" />
            Runs
            <ChevronDown
              className={cn("size-3.5 transition-transform", showRuns && "rotate-180")}
              aria-hidden="true"
            />
          </button>
          {showRuns && <div className="mt-1.5">{runPanel}</div>}
        </div>
      )}

      <form
        onSubmit={send}
        className={
          compact
            ? "z-10 rounded-[1.75rem] border border-white/10 bg-card/95 p-2.5 shadow-[0_10px_40px_-12px_rgba(0,0,0,0.45)] backdrop-blur"
            : "z-10 rounded-[1.75rem] border border-black/5 bg-card p-2.5 shadow-[0_10px_40px_-16px_rgba(0,0,0,0.35)]"
        }
      >
        <Textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={2}
          placeholder="Ask anything, or tell me what to do."
          className="min-h-16 resize-none border-0 bg-transparent px-3 py-2.5 text-body caret-[var(--foreground)] shadow-none focus-visible:ring-0"
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex min-w-0 max-w-[min(14rem,42vw)] items-center gap-1 rounded-full bg-secondary px-2.5 py-1.5 text-caption text-foreground hover:opacity-85"
              >
                <span className="truncate">{shortModel(model)}</span>
                <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="top" className="w-56">
              {groups.map(([provider, list], index) => (
                <React.Fragment key={provider}>
                  {index > 0 && <DropdownMenuSeparator />}
                  <DropdownMenuLabel>{provider}</DropdownMenuLabel>
                  {list.map((entry) => (
                    <DropdownMenuItem key={entry} onSelect={() => pickModel(entry)} className="text-caption">
                      <span className="min-w-0 flex-1 truncate">{entry.slice(provider.length + 1)}</span>
                      {entry === model && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                    </DropdownMenuItem>
                  ))}
                </React.Fragment>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setAdding(true)}>Add provider</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <OptionMenu
            on={tools}
            icon={Wrench}
            label="Tools"
            description="What the chat can use on this computer."
            items={TOOLS}
            onToggle={toggleTools}
          />
          <OptionMenu
            on={skills}
            icon={BookOpen}
            label="Skills"
            description="Reviewed workflows the chat can follow."
            items={SKILLS}
            onToggle={toggleSkills}
          />
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            {busy && (
              <button
                type="button"
                onClick={stopTurn}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-secondary px-3 py-2 text-caption text-foreground hover:opacity-85"
              >
                <Square className="size-3 fill-current" aria-hidden="true" />
                Stop
              </button>
            )}

            {compact && !busy && (
              <button
                type="button"
                onClick={startNewChat}
                aria-label="New chat"
                title="New chat"
                className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <SquarePen className="size-4" aria-hidden="true" />
              </button>
            )}

            <Button
              type="submit"
              size="sm"
              disabled={busy || !text.trim()}
              className="size-9 shrink-0 rounded-full p-0 transition-transform enabled:hover:scale-[1.04] disabled:opacity-40"
            >
              <Send className="size-4" aria-hidden="true" />
              <span className="sr-only">Send</span>
            </Button>
          </div>
        </div>
      </form>

      <ProviderDialog
        open={adding}
        onClose={() => setAdding(false)}
        onAdded={(provider, addedModels) => {
          setModels(addedModels);
          if (provider.models.length) pickModel(`${provider.id}/${provider.models[0]}`);
        }}
      />
    </div>
  );
}

function OptionMenu({
  on,
  icon: Icon,
  label,
  description,
  items,
  onToggle,
}: {
  on: boolean;
  icon: typeof Wrench;
  label: string;
  description: string;
  items: { name: string; note: string }[];
  onToggle: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-pressed={on}
          className={cn(
            "flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-caption",
            on ? "bg-accent text-accent-foreground" : "bg-secondary text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="size-3.5" aria-hidden="true" />
          {label}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-64">
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        <p className="px-2 pb-1.5 text-caption text-muted-foreground">{description}</p>
        {items.map((item) => (
          <div key={item.name} className="flex items-start gap-2 px-2 py-1">
            <Check
              className={cn("mt-0.5 size-3.5 shrink-0", on ? "text-[var(--good-ink)]" : "text-muted-foreground/40")}
              aria-hidden="true"
            />
            <span className="min-w-0">
              <span className="block text-caption">{item.name}</span>
              <span className="block text-micro text-muted-foreground">{item.note}</span>
            </span>
          </div>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onToggle}>{on ? `Turn off ${label.toLowerCase()}` : `Turn on ${label.toLowerCase()}`}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ProviderDialog({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: (provider: Provider, models: string[]) => void;
}) {
  const [name, setName] = React.useState("");
  const [baseUrl, setBaseUrl] = React.useState("https://api.openai.com/v1");
  const [apiKey, setApiKey] = React.useState("");
  const [modelList, setModelList] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  async function submit() {
    setBusy(true);
    try {
      const { providers } = await apiSend<{ providers: Provider[] }>("/api/chat", "POST", {
        provider: { name, baseUrl, apiKey, models: modelList },
      });
      const provider = providers.find((item) => item.name === name.trim());
      const { models } = await apiGet<{ models: string[] }>("/api/chat/models");
      toast.success("Provider added");
      setApiKey("");
      setModelList("");
      onClose();
      if (provider) onAdded(provider, models);
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not add the provider");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add provider</DialogTitle>
          <DialogDescription>An OpenAI-compatible API. The key stays on this computer.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Name</span>
            <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="My relay" />
          </label>
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Base URL</span>
            <Input value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder="https://api.example.com/v1" />
          </label>
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">API key</span>
            <Input
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              autoComplete="off"
              placeholder="sk-…"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Models, comma separated</span>
            <Input
              value={modelList}
              onChange={(event) => setModelList(event.target.value)}
              placeholder="gpt-5, gpt-5-mini"
            />
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || !name.trim() || !apiKey.trim() || !modelList.trim()}>
            {busy ? "Saving…" : "Add"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
