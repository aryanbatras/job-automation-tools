"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Play, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { apiSend } from "@/lib/client/api";

interface WhatsAppDefaultsInput {
  channels: string[];
  filters: string[];
  remoteOnly: boolean;
  linksOnly: boolean;
  sinceDays: number;
}

const READ_WINDOWS = [
  { value: 1, label: "Today only" },
  { value: 3, label: "Last 3 days" },
  { value: 7, label: "Last 7 days" },
  { value: 14, label: "Last 14 days" },
  { value: 30, label: "Last 30 days" },
  { value: 90, label: "Last 90 days" },
  { value: 0, label: "Visible messages only, no deep scroll" },
];

export function WhatsAppRead({
  channels: initialChannels,
  filters: initialFilters,
  remoteOnly: initialRemoteOnly,
  linksOnly: initialLinksOnly,
  sinceDays: initialSinceDays = 7,
  availableChannels,
  withStart = false,
}: {
  channels: string[];
  filters: string[];
  remoteOnly: boolean;
  linksOnly: boolean;
  sinceDays?: number;
  availableChannels: string[];
  withStart?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<"save" | "start" | null>(null);
  const [selected, setSelected] = React.useState<string[]>(initialChannels);
  const [custom, setCustom] = React.useState("");
  const [filters, setFilters] = React.useState(initialFilters.join(", "));
  const [remoteOnly, setRemoteOnly] = React.useState(initialRemoteOnly);
  const [linksOnly, setLinksOnly] = React.useState(initialLinksOnly);
  const [sinceDays, setSinceDays] = React.useState(initialSinceDays);

  const options = [...new Set([...availableChannels, ...selected])].filter(Boolean);
  const all = selected.length === 0;

  function payload(): WhatsAppDefaultsInput {
    return {
      channels: selected,
      filters: filters.split(",").map((word) => word.trim()).filter(Boolean),
      remoteOnly,
      linksOnly,
      sinceDays,
    };
  }

  function saveDefaults(): Promise<unknown> {
    return apiSend("/api/preferences", "PATCH", { whatsapp: payload() });
  }

  function toggleChannel(channel: string) {
    setSelected((current) =>
      current.includes(channel) ? current.filter((item) => item !== channel) : [...current, channel],
    );
  }

  function addCustom() {
    const name = custom.trim();
    if (!name) return;
    setSelected((current) => (current.includes(name) ? current : [...current, name]));
    setCustom("");
  }

  async function persist(showToast: boolean) {
    try {
      await saveDefaults();
      if (showToast) toast.success("WhatsApp read defaults saved");
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not save the defaults");
      return false;
    }
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("save");
    await persist(true);
    setBusy(null);
  }

  async function startNow() {
    setBusy("start");
    try {
      const { run } = await apiSend<{ run: { id: string } }>("/api/whatsapp/read", "POST", {
        channels: initialChannels,
        filters: initialFilters,
        remoteOnly: initialRemoteOnly,
        linksOnly: initialLinksOnly,
        sinceDays: initialSinceDays,
      });
      toast.success("WhatsApp read started. The browser opens WhatsApp Web.");
      router.push(`/automation/runs/${run.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not start the read");
    } finally {
      setBusy(null);
    }
  }

  async function start() {
    setBusy("start");
    try {
      await saveDefaults().catch(() => null);
      const { run } = await apiSend<{ run: { id: string } }>("/api/whatsapp/read", "POST", payload());
      setOpen(false);
      toast.success("WhatsApp read started. The browser opens WhatsApp Web.");
      router.push(`/automation/runs/${run.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not start the read");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <div className="flex flex-wrap items-center gap-2">
        <DialogTrigger asChild>
          <button
            type="button"
            className="inline-flex h-10 items-center gap-2 rounded-full bg-secondary px-4 text-label font-medium text-foreground hover:bg-accent"
          >
            <Settings className="size-4" aria-hidden="true" />
            Filters
          </button>
        </DialogTrigger>
        {withStart && (
          <Button size="sm" className="h-10 rounded-full px-4" disabled={busy !== null} onClick={() => void startNow()}>
            <Play className="size-4" aria-hidden="true" />
            {busy === "start" ? "Starting…" : "Start read"}
          </Button>
        )}
      </div>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>WhatsApp read</DialogTitle>
          <DialogDescription>Read-only. Open WhatsApp Web and the Channels tab first.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-label text-muted-foreground">Channels to read</legend>
            <label className="flex items-center gap-2 rounded-xl bg-secondary px-3 py-2 text-label">
              <input
                type="checkbox"
                checked={all}
                onChange={(event) => setSelected(event.target.checked ? [] : options.slice(0, 1))}
              />
              All channels in the Channels tab
            </label>
            {options.length > 0 ? (
              <div className="grid max-h-44 gap-1 overflow-y-auto rounded-xl bg-secondary px-3 py-2 sm:grid-cols-2">
                {options.map((channel) => (
                  <label key={channel} className="flex min-w-0 items-center gap-2 py-1 text-label">
                    <input
                      type="checkbox"
                      checked={selected.includes(channel)}
                      onChange={() => toggleChannel(channel)}
                    />
                    <span className="truncate">{channel}</span>
                  </label>
                ))}
              </div>
            ) : (
              <p className="rounded-xl bg-secondary px-3 py-2 text-caption text-muted-foreground">
                No channels saved yet. Leave the selection empty to read every channel once; the names are saved after
                that read.
              </p>
            )}
            <div className="flex gap-2">
              <Input
                value={custom}
                onChange={(event) => setCustom(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addCustom();
                  }
                }}
                placeholder="Add a channel name not listed"
                className="h-9"
              />
              <Button type="button" size="sm" variant="outline" onClick={addCustom} disabled={!custom.trim()}>
                Add
              </Button>
            </div>
          </fieldset>

          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Keep messages matching any keyword</span>
            <Input
              value={filters}
              onChange={(event) => setFilters(event.target.value)}
              placeholder="remote, engineer, hiring"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">How far back to scroll each channel</span>
            <SelectField
              value={String(sinceDays)}
              onChange={(event) => setSinceDays(Number(event.target.value))}
              className="w-full"
            >
              {READ_WINDOWS.map((window) => (
                <option key={window.value} value={window.value}>
                  {window.label}
                </option>
              ))}
            </SelectField>
          </label>

          <div className="space-y-1.5">
            <span className="text-label text-muted-foreground">Message filters</span>
            <label className="flex items-center gap-2 text-label">
              <input type="checkbox" checked={remoteOnly} onChange={(event) => setRemoteOnly(event.target.checked)} />
              Remote only
            </label>
            <label className="flex items-center gap-2 text-label">
              <input type="checkbox" checked={linksOnly} onChange={(event) => setLinksOnly(event.target.checked)} />
              Links only
            </label>
          </div>

          <DialogFooter className="flex-wrap gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="outline" disabled={busy !== null}>
              {busy === "save" ? "Saving…" : "Save defaults"}
            </Button>
            <Button type="button" onClick={() => void start()} disabled={busy !== null}>
              {busy === "start" ? "Starting…" : "Start read"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function WhatsAppTalk({
  runId,
  events,
}: {
  runId: string;
  events: { at: string; type: string; message: string; level: string }[];
}) {
  const router = useRouter();
  const [reply, setReply] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      await apiSend(`/api/runs/${runId}/resume`, "POST", { message: reply });
      setReply("");
      toast.success("Reply sent to the agent");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not send the reply");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="whatsapp-talk" className="rounded-2xl bg-card px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="whatsapp-talk" className="text-title font-semibold">
          Conversation
        </h2>
        <a href={`/automation/runs/${runId}`} className="text-caption text-primary">
          Open run
        </a>
      </div>
      <ol className="mt-3 space-y-2">
        {events.map((event, index) => (
          <li
            key={`${event.at}-${index}`}
            className={
              event.type === "paused" || event.type === "error"
                ? "max-w-prose rounded-2xl bg-[var(--highlight-soft)] px-4 py-2 text-label text-[var(--highlight-ink)]"
                : "max-w-prose rounded-2xl bg-secondary px-4 py-2 text-label"
            }
          >
            <p className="whitespace-pre-wrap">{event.message}</p>
          </li>
        ))}
      </ol>
      <form onSubmit={send} className="mt-3 flex flex-wrap items-center gap-2">
        <Input
          value={reply}
          onChange={(event) => setReply(event.target.value)}
          placeholder="Reply: which jobs should I queue? Or all."
          className="h-9 min-w-0 flex-1 rounded-xl"
        />
        <Button type="submit" size="sm" disabled={busy || !reply.trim()}>
          {busy ? "Sending…" : "Send"}
        </Button>
      </form>
    </section>
  );
}

export function PromoteMessage({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);

  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const { job } = await apiSend<{ job: { id: string } }>(
            `/api/whatsapp/messages/${id}/promote`,
            "POST",
            {},
          );
          toast.success("Job added from the message");
          router.push(`/jobs/${job.id}`);
        } catch (error) {
          toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not promote the message");
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? "Adding…" : "Add as job"}
    </Button>
  );
}

export function QueueJob({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);

  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={busy || status === "queued"}
      onClick={async () => {
        setBusy(true);
        try {
          await apiSend(`/api/jobs/${id}/queue`, "POST", {});
          toast.success("Job queued");
          router.refresh();
        } catch (error) {
          toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not queue the job");
        } finally {
          setBusy(false);
        }
      }}
    >
      {status === "queued" ? "Queued" : busy ? "Queuing…" : "Queue"}
    </Button>
  );
}
