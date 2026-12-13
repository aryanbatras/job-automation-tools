"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Paperclip, Pencil, Plus, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SelectField } from "@/components/ui/select-field";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { StatusDot } from "@/components/status-dot";
import { apiSend } from "@/lib/client/api";
import { formatRelative } from "@/lib/utils";

interface Draft {
  id: string;
  to: string;
  bcc: string;
  subject: string;
  body: string;
  attachment: string | null;
  status: string;
  sentAt: string | null;
  error: string | null;
}

interface QueueItem {
  status: string;
  error: string | null;
}

export function JobEmail({
  jobId,
  drafts,
  queue,
  config,
  templates,
  resume,
}: {
  jobId: string;
  drafts: Draft[];
  queue: Record<string, QueueItem>;
  config: { fromName: string; fromEmail: string; smtpEnabled: boolean };
  templates: { id: string; name: string }[];
  resume: { path: string | null; name: string };
}) {
  const router = useRouter();
  const draft = drafts[0] ?? null;
  const [busy, setBusy] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [to, setTo] = React.useState("");
  const [templateId, setTemplateId] = React.useState(templates[0]?.id ?? "");
  const [value, setValue] = React.useState(() => ({
    to: draft?.to ?? "",
    bcc: draft?.bcc ?? "",
    subject: draft?.subject ?? "",
    body: draft?.body ?? "",
  }));

  React.useEffect(() => {
    if (!draft) return;
    setValue({ to: draft.to, bcc: draft.bcc ?? "", subject: draft.subject, body: draft.body });
    setEditing(false);
  }, [draft?.id, draft?.status, draft?.sentAt]);

  const locked = draft?.status === "sent";
  const queued = draft ? queue[draft.id] : undefined;
  const inFlight = queued?.status === "queued" || queued?.status === "sending";
  const from = config.fromEmail || "Gmail account in Chrome";

  async function run(label: string, work: () => Promise<unknown>, note?: string) {
    setBusy(label);
    try {
      await work();
      if (note) toast.success(note);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  async function create() {
    await run(
      "create",
      () => apiSend("/api/email/drafts", "POST", { jobId, to: to || undefined, templateId: templateId || undefined }),
      "Draft created. Review it before sending.",
    );
  }

  async function save() {
    if (!draft) return;
    await run("save", () => apiSend(`/api/email/drafts/${draft.id}`, "PATCH", value), "Draft saved");
    setEditing(false);
  }

  async function upload(file: File) {
    if (!draft) return;
    setBusy("upload");
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch(`/api/email/drafts/${draft.id}/attachment`, { method: "POST", body: form });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(String(data.error ?? "Upload failed"));
      toast.success("Attachment replaced");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Upload failed");
    } finally {
      setBusy(null);
    }
  }

  async function send() {
    if (!draft) return;
    setBusy("send");
    try {
      await apiSend(`/api/email/drafts/${draft.id}`, "PATCH", value);
      await apiSend(`/api/email/drafts/${draft.id}/approve`, "POST", {});
      await apiSend("/api/email/queue", "POST", { draftId: draft.id });
      toast.success("Queued. Gmail sends it in the background.");
      setConfirming(false);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not queue the email");
    } finally {
      setBusy(null);
    }
  }

  if (!draft) {
    return (
      <section className="rounded-2xl bg-card px-5 py-4">
        <h3 className="text-title font-semibold">Application email</h3>
        <p className="mt-1 max-w-prose text-label text-muted-foreground">
          No draft yet. The portal fills the template from this job and your confirmed profile. Missing values stay
          visible as <span className="font-mono">{"{{placeholders}}"}</span> and block sending until you fill them.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="text-caption text-muted-foreground">To</span>
            <Input
              type="email"
              value={to}
              placeholder="recipient if the listing has none"
              onChange={(event) => setTo(event.target.value)}
            />
          </label>
          <label className="space-y-1">
            <span className="text-caption text-muted-foreground">Template</span>
            <SelectField value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </SelectField>
          </label>
        </div>
        <Button className="mt-3" disabled={busy === "create"} onClick={() => void create()}>
          <Plus className="size-4" aria-hidden="true" />
          {busy === "create" ? "Drafting…" : "Create email draft"}
        </Button>
      </section>
    );
  }

  return (
    <section className="rounded-2xl bg-card px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-title font-semibold">Application email</h3>
        <StatusDot tone={draft.status === "sent" ? "good" : draft.status === "failed" ? "bad" : "warn"}>
          {draft.status}
        </StatusDot>
        {queued && <StatusDot tone={queued.status === "sent" ? "good" : queued.status === "failed" ? "bad" : "warn"}>gmail {queued.status}</StatusDot>}
        {draft.sentAt && <span className="text-caption text-muted-foreground">sent {formatRelative(draft.sentAt)}</span>}
        <div className="ml-auto flex gap-1">
          {!locked && !editing && (
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
              <Pencil className="size-3.5" aria-hidden="true" />
              Edit
            </Button>
          )}
          {!locked && (
            <ConfirmDialog
              title="Delete this draft?"
              description="The email is not sent. This cannot be undone."
              confirmLabel="Delete draft"
              onConfirm={() => run("delete", () => apiSend(`/api/email/drafts/${draft.id}`, "DELETE"), "Draft deleted")}
              trigger={
                <Button size="sm" variant="ghost" disabled={busy !== null || inFlight}>
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  Delete
                </Button>
              }
            />
          )}
        </div>
      </div>

      {editing ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="text-caption text-muted-foreground">To</span>
            <Input type="email" value={value.to} onChange={(event) => setValue({ ...value, to: event.target.value })} />
          </label>
          <label className="space-y-1">
            <span className="text-caption text-muted-foreground">Bcc</span>
            <Input
              value={value.bcc}
              placeholder="optional, comma separated"
              onChange={(event) => setValue({ ...value, bcc: event.target.value })}
            />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="text-caption text-muted-foreground">Subject</span>
            <Input value={value.subject} onChange={(event) => setValue({ ...value, subject: event.target.value })} />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="text-caption text-muted-foreground">Body</span>
            <textarea
              value={value.body}
              rows={12}
              onChange={(event) => setValue({ ...value, body: event.target.value })}
              className="w-full rounded-xl bg-secondary px-3 py-2 text-label outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>
          {/\{\{[^}]+\}\}/.test(`${value.subject}\n${value.body}`) && (
            <p className="text-caption text-[var(--bad-ink)] sm:col-span-2">
              Unresolved placeholders remain. Sending is blocked until every value is real.
            </p>
          )}
          <div className="flex items-center gap-2 sm:col-span-2">
            <Button size="sm" disabled={busy === "save"} onClick={() => void save()}>
              {busy === "save" ? "Saving…" : "Save draft"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setValue({ to: draft.to, bcc: draft.bcc ?? "", subject: draft.subject, body: draft.body });
                setEditing(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-3 text-label">
          <dl className="grid gap-2 sm:grid-cols-2">
            <div>
              <dt className="text-caption text-muted-foreground">From</dt>
              <dd className="break-all">{from}</dd>
            </div>
            <div>
              <dt className="text-caption text-muted-foreground">To</dt>
              <dd className="break-all">{draft.to}</dd>
            </div>
            {draft.bcc && (
              <div>
                <dt className="text-caption text-muted-foreground">Bcc</dt>
                <dd className="break-all">{draft.bcc}</dd>
              </div>
            )}
            <div className="sm:col-span-2">
              <dt className="text-caption text-muted-foreground">Subject</dt>
              <dd>{draft.subject}</dd>
            </div>
          </dl>
          <div>
            <p className="text-caption text-muted-foreground">Body</p>
            <p className="mt-1 max-w-prose whitespace-pre-wrap leading-relaxed">{draft.body}</p>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <span className="inline-flex items-center gap-1.5 truncate text-caption text-muted-foreground">
          <Paperclip className="size-3.5" aria-hidden="true" />
          {draft.attachment ? draft.attachment.split("/").pop() : "no attachment"}
        </span>
        {!locked && (
          <>
            <Button
              size="sm"
              variant="ghost"
              disabled={!resume.path || busy !== null}
              onClick={() =>
                void run(
                  "attach",
                  () => apiSend(`/api/email/drafts/${draft.id}`, "PATCH", { attachment: resume.path }),
                  "Resume attached",
                )
              }
            >
              {resume.path ? "Attach resume" : "No resume on file"}
            </Button>
            {draft.attachment && (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    "detach",
                    () => apiSend(`/api/email/drafts/${draft.id}`, "PATCH", { attachment: null }),
                    "Attachment removed",
                  )
                }
              >
                <X className="size-3.5" aria-hidden="true" />
                Remove
              </Button>
            )}
            <label className="cursor-pointer rounded-lg px-2.5 py-1.5 text-label text-muted-foreground hover:text-foreground">
              {busy === "upload" ? "Uploading…" : "Upload file"}
              <input
                type="file"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void upload(file);
                  event.currentTarget.value = "";
                }}
              />
            </label>
          </>
        )}
        {!locked && (
          <Button
            size="sm"
            className="ml-auto"
            disabled={busy !== null || inFlight}
            onClick={() => setConfirming(true)}
          >
            <Send className="size-4" aria-hidden="true" />
            {queued?.status === "sending" ? "Sending…" : queued?.status === "queued" ? "Queued" : "Send email"}
          </Button>
        )}
      </div>

      {draft.error && <p className="mt-2 text-caption text-[var(--bad-ink)]">Last error: {draft.error}</p>}
      {queued?.error && <p className="mt-2 text-caption text-[var(--bad-ink)]">Queue: {queued.error}</p>}

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Send this email?</DialogTitle>
            <DialogDescription>
              One send through your Gmail tab in Chrome. It runs in the background. Sending cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <dl className="grid gap-2 text-label sm:grid-cols-2">
            <div>
              <dt className="text-caption text-muted-foreground">From</dt>
              <dd className="break-all">{from}</dd>
            </div>
            <div>
              <dt className="text-caption text-muted-foreground">To</dt>
              <dd className="break-all">{value.to || draft.to}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-caption text-muted-foreground">Subject</dt>
              <dd>{value.subject}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-caption text-muted-foreground">Attachment</dt>
              <dd className="break-all">
                {draft.attachment ? draft.attachment.split("/").pop() : "none"}
              </dd>
            </div>
          </dl>
          <div className="max-h-64 overflow-y-auto rounded-xl bg-secondary px-4 py-3">
            <p className="whitespace-pre-wrap text-label leading-relaxed">{value.body}</p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button disabled={busy === "send" || inFlight} onClick={() => void send()}>
              {busy === "send" ? "Queueing…" : "Yes, send this email"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
