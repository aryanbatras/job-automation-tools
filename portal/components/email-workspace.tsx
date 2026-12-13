"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { StatusDot } from "@/components/status-dot";
import { apiSend } from "@/lib/client/api";
import { formatRelative } from "@/lib/utils";

interface Config {
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  fromName: string;
  fromEmail: string;
  hasPass: boolean;
}

interface Draft {
  id: string;
  jobId: string;
  to: string;
  bcc: string;
  subject: string;
  body: string;
  attachment: string | null;
  status: string;
  approvedAt: string | null;
  sentAt: string | null;
  error: string | null;
  createdAt: string;
}

interface JobOption {
  id: string;
  title: string;
  status: string;
}

interface Template {
  id: string;
  name: string;
  subject: string;
  body: string;
}

interface Resume {
  path: string | null;
  name: string;
}

interface QueueItem {
  id: string;
  draftId: string;
  to: string;
  subject: string;
  status: string;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  error: string | null;
}

const tone = (status: string) =>
  status === "sent"
    ? "good"
    : status === "failed"
      ? "bad"
      : status === "approved" || status === "queued" || status === "sending"
        ? "warn"
        : "neutral";

const STARTER = {
  name: "New template",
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
  ].join("\n"),
};

export function EmailWorkspace({
  config,
  drafts,
  jobs,
  templates,
  resume,
  queue,
  initialJobId,
}: {
  config: Config;
  drafts: Draft[];
  jobs: JobOption[];
  templates: Template[];
  resume: Resume;
  queue: QueueItem[];
  initialJobId?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [form, setForm] = React.useState({
    host: config.host || "smtp.gmail.com",
    port: config.port || 465,
    secure: config.secure,
    user: config.user,
    pass: "",
    fromName: config.fromName,
    fromEmail: config.fromEmail,
  });
  const [jobId, setJobId] = React.useState(initialJobId || jobs[0]?.id || "");
  const [templateId, setTemplateId] = React.useState(templates[0]?.id ?? "");
  const [to, setTo] = React.useState("");
  const [recipients, setRecipients] = React.useState<string[]>([]);
  const [edits, setEdits] = React.useState<Record<string, { to: string; bcc: string; subject: string; body: string }>>({});
  const [templateEdits, setTemplateEdits] = React.useState<Record<string, { name: string; subject: string; body: string }>>({});

  const edit = (draft: Draft) =>
    edits[draft.id] ?? { to: draft.to, bcc: draft.bcc, subject: draft.subject, body: draft.body };
  const templateEdit = (template: Template) =>
    templateEdits[template.id] ?? { name: template.name, subject: template.subject, body: template.body };

  function change(draft: Draft, patch: Partial<{ to: string; bcc: string; subject: string; body: string }>) {
    setEdits((current) => ({ ...current, [draft.id]: { ...edit(draft), ...patch } }));
  }

  function changeTemplate(template: Template, patch: Partial<{ name: string; subject: string; body: string }>) {
    setTemplateEdits((current) => ({ ...current, [template.id]: { ...templateEdit(template), ...patch } }));
  }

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

  async function uploadAttachment(draft: Draft, file: File) {
    setBusy(`upload-${draft.id}`);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch(`/api/email/drafts/${draft.id}/attachment`, { method: "POST", body: form });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(String(data.error ?? "Upload failed"));
      toast.success("Attachment replaced. Approval cleared.");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Upload failed");
    } finally {
      setBusy(null);
    }
  }

  const queueFor = (draftId: string) => queue.find((item) => item.draftId === draftId);

  React.useEffect(() => {
    if (!queue.some((item) => item.status === "queued" || item.status === "sending")) return;
    const timer = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(timer);
  }, [queue, router]);

  React.useEffect(() => {
    if (!jobId) return;
    let live = true;
    fetch(`/api/email/recipients?jobId=${encodeURIComponent(jobId)}`)
      .then((response) => (response.ok ? response.json() : { recipients: [] }))
      .then((data) => {
        if (!live) return;
        const found: string[] = Array.isArray(data.recipients) ? data.recipients : [];
        setRecipients(found);
        setTo(found[0] ?? "");
      })
      .catch(() => {
        if (live) setRecipients([]);
      });
    return () => {
      live = false;
    };
  }, [jobId]);

  return (
    <div className="space-y-6">
      <section aria-labelledby="email-config" className="rounded-2xl bg-card px-5 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="email-config" className="text-title font-semibold">
            Sending account
          </h2>
          <StatusDot tone={config.configured && config.hasPass ? "good" : "warn"}>
            {config.configured && config.hasPass ? "ready" : "not configured"}
          </StatusDot>
        </div>
        <p className="mt-1 max-w-prose text-label text-muted-foreground">
          SMTP credentials stay on this machine in <span className="font-mono text-caption">portal/data/email.json</span>.
          The password is never returned by the API. Gmail needs an App Password, not your account password.
          Sending through Gmail in your browser does not need these credentials.
        </p>
        <form
          className="mt-3 grid gap-3 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run("config", () => apiSend("/api/email/config", "PUT", form), "Sending account saved");
          }}
        >
          <label className="space-y-1.5">
            <span className="text-label text-muted-foreground">SMTP host</span>
            <Input value={form.host} onChange={(event) => setForm({ ...form, host: event.target.value })} required />
          </label>
          <label className="space-y-1.5">
            <span className="text-label text-muted-foreground">Port</span>
            <Input
              type="number"
              value={form.port}
              onChange={(event) => setForm({ ...form, port: Number(event.target.value) })}
              required
            />
          </label>
          <label className="space-y-1.5">
            <span className="text-label text-muted-foreground">User</span>
            <Input
              type="email"
              value={form.user}
              onChange={(event) => setForm({ ...form, user: event.target.value })}
              placeholder="you@gmail.com"
            />
          </label>
          <label className="space-y-1.5">
            <span className="text-label text-muted-foreground">Password / App Password</span>
            <Input
              type="password"
              value={form.pass}
              onChange={(event) => setForm({ ...form, pass: event.target.value })}
              placeholder={config.hasPass ? "stored — leave blank to keep" : "app password"}
              autoComplete="new-password"
            />
          </label>
          <label className="space-y-1.5">
            <span className="text-label text-muted-foreground">From name</span>
            <Input value={form.fromName} onChange={(event) => setForm({ ...form, fromName: event.target.value })} />
          </label>
          <label className="space-y-1.5">
            <span className="text-label text-muted-foreground">From email</span>
            <Input
              type="email"
              value={form.fromEmail}
              onChange={(event) => setForm({ ...form, fromEmail: event.target.value })}
              placeholder="defaults to user"
            />
          </label>
          <label className="flex items-center gap-2 text-label">
            <input
              type="checkbox"
              checked={form.secure}
              onChange={(event) => setForm({ ...form, secure: event.target.checked })}
            />
            TLS on connect (port 465)
          </label>
          <div className="flex items-end justify-end">
            <Button type="submit" disabled={busy === "config"}>
              {busy === "config" ? "Saving…" : "Save account"}
            </Button>
          </div>
        </form>
      </section>

      <section aria-labelledby="email-draft" className="rounded-2xl bg-card px-5 py-4">
        <h2 id="email-draft" className="text-title font-semibold">
          New draft
        </h2>
        <p className="mt-1 text-label text-muted-foreground">
          Scrapes addresses from the job message, picks the first one, and attaches your confirmed resume. Nothing sends
          until you approve it.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="text-caption text-muted-foreground">Job</span>
            <SelectField value={jobId} onChange={(event) => setJobId(event.target.value)}>
              {jobs.length === 0 && <option value="">No jobs yet</option>}
              {jobs.map((job) => (
                <option key={job.id} value={job.id}>
                  {job.title.slice(0, 80)} · {job.status}
                </option>
              ))}
            </SelectField>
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
          <label className="space-y-1 sm:col-span-2">
            <span className="text-caption text-muted-foreground">To</span>
            <Input
              type="email"
              value={to}
              placeholder="no address found — paste one"
              onChange={(event) => setTo(event.target.value)}
            />
          </label>
          {recipients.length > 1 && (
            <div className="flex flex-wrap gap-1.5 sm:col-span-2">
              {recipients.map((address) => (
                <button
                  key={address}
                  type="button"
                  onClick={() => setTo(address)}
                  className="rounded-full bg-secondary px-2.5 py-1 font-mono text-caption text-muted-foreground hover:text-foreground"
                >
                  {address}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-end justify-end sm:col-span-2">
            <Button
              disabled={!jobId || busy === "create"}
              onClick={() =>
                run(
                  "create",
                  () =>
                    apiSend("/api/email/drafts", "POST", {
                      jobId,
                      to: to || undefined,
                      templateId: templateId || undefined,
                    }),
                  "Draft created. Review it before approving.",
                )
              }
            >
              {busy === "create" ? "Drafting…" : "Create draft"}
            </Button>
          </div>
        </div>
      </section>

      <section aria-labelledby="email-queue" className="space-y-2">
        <h2 id="email-queue" className="text-title font-semibold">
          Gmail queue
        </h2>
        <p className="text-caption text-muted-foreground">
          Sends run one at a time in the background. Queue as many approved drafts as you like. A failed item is never
          retried automatically; check Gmail Sent before queueing it again.
        </p>
        {queue.length === 0 ? (
          <p className="rounded-2xl bg-card px-5 py-4 text-label text-muted-foreground">Nothing queued.</p>
        ) : (
          <ul className="space-y-1">
            {queue.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-card px-5 py-3">
                <StatusDot tone={tone(item.status)}>{item.status}</StatusDot>
                <span className="font-mono text-caption text-muted-foreground">{item.to}</span>
                <span className="min-w-0 flex-1 truncate text-label">{item.subject}</span>
                <span className="text-caption text-muted-foreground">
                  {formatRelative(item.endedAt ?? item.startedAt ?? item.createdAt)}
                </span>
                {item.error && <span className="w-full text-caption text-[var(--bad-ink)]">{item.error}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="email-outbox" className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="email-outbox" className="text-title font-semibold">
            Outbox
          </h2>
          <Button asChild variant="outline" size="sm" disabled={drafts.length === 0}>
            <a href="/api/email/export" download>
              Download ZIP
            </a>
          </Button>
        </div>
        <p className="text-caption text-muted-foreground">
          Send via Gmail saves your edits, approves the draft, and queues it. The queue sends one email at a time in the
          background; each draft is sent once, then verified.
        </p>
        {drafts.length === 0 ? (
          <p className="rounded-2xl bg-card px-5 py-4 text-label text-muted-foreground">
            No drafts yet. Pick a job above.
          </p>
        ) : (
          drafts.map((draft) => {
            const value = edit(draft);
            const locked = draft.status === "sent";
            const queued = queueFor(draft.id);
            return (
              <article key={draft.id} className="rounded-2xl bg-card px-5 py-4">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <Link href={`/jobs/${draft.jobId}`} className="text-label font-medium hover:underline">
                    {jobs.find((job) => job.id === draft.jobId)?.title.slice(0, 70) ?? draft.jobId}
                  </Link>
                  <StatusDot tone={tone(draft.status)}>{draft.status}</StatusDot>
                  {queued && (
                    <StatusDot tone={tone(queued.status)}>gmail {queued.status}</StatusDot>
                  )}
                  <span className="text-caption text-muted-foreground">created {formatRelative(draft.createdAt)}</span>
                  {draft.sentAt && (
                    <span className="text-caption text-muted-foreground">sent {formatRelative(draft.sentAt)}</span>
                  )}
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="text-caption text-muted-foreground">To</span>
                    <Input
                      type="email"
                      value={value.to}
                      disabled={locked}
                      onChange={(event) => change(draft, { to: event.target.value })}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-caption text-muted-foreground">Bcc</span>
                    <Input
                      value={value.bcc}
                      disabled={locked}
                      placeholder="optional, comma separated"
                      onChange={(event) => change(draft, { bcc: event.target.value })}
                    />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-caption text-muted-foreground">Subject</span>
                    <Input
                      value={value.subject}
                      disabled={locked}
                      onChange={(event) => change(draft, { subject: event.target.value })}
                    />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-caption text-muted-foreground">Body</span>
                    <textarea
                      value={value.body}
                      disabled={locked}
                      rows={9}
                      onChange={(event) => change(draft, { body: event.target.value })}
                      className="w-full rounded-xl bg-secondary px-3 py-2 text-label outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </label>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="truncate font-mono text-caption text-muted-foreground">
                    attachment: {draft.attachment ? draft.attachment.split("/").pop() : "none"}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={locked || !resume.path || busy === `attach-${draft.id}`}
                    onClick={() =>
                      run(
                        `attach-${draft.id}`,
                        () => apiSend(`/api/email/drafts/${draft.id}`, "PATCH", { ...value, attachment: resume.path }),
                        "Resume attached. Approval cleared.",
                      )
                    }
                  >
                    {resume.path ? "Attach resume" : "No resume on file"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={locked || !draft.attachment || busy === `detach-${draft.id}`}
                    onClick={() =>
                      run(
                        `detach-${draft.id}`,
                        () => apiSend(`/api/email/drafts/${draft.id}`, "PATCH", { ...value, attachment: null }),
                        "Attachment removed. Approval cleared.",
                      )
                    }
                  >
                    Remove
                  </Button>
                  <label
                    className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-label ${
                      locked ? "pointer-events-none opacity-50" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {busy === `upload-${draft.id}` ? "Uploading…" : "Upload file"}
                    <input
                      type="file"
                      className="hidden"
                      disabled={locked}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) void uploadAttachment(draft, file);
                        event.currentTarget.value = "";
                      }}
                    />
                  </label>
                </div>

                {draft.error && <p className="mt-2 text-label text-[var(--bad-ink)]">Last error: {draft.error}</p>}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={locked || busy === `save-${draft.id}`}
                    onClick={() =>
                      run(`save-${draft.id}`, () => apiSend(`/api/email/drafts/${draft.id}`, "PATCH", value), "Draft saved. Approval cleared.")
                    }
                  >
                    Save
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={locked || busy === `approve-${draft.id}`}
                    onClick={() =>
                      run(`approve-${draft.id}`, () => apiSend(`/api/email/drafts/${draft.id}/approve`, "POST", {}), "Approved. Ready to send.")
                    }
                  >
                    Approve
                  </Button>
                  <ConfirmDialog
                    title="Queue this email through Gmail?"
                    description={`It goes to ${draft.to} once, in the background. Check the address before you continue.`}
                    confirmLabel="Queue email"
                    onConfirm={() =>
                      run(
                        `gmail-${draft.id}`,
                        async () => {
                          await apiSend(`/api/email/drafts/${draft.id}`, "PATCH", value);
                          await apiSend(`/api/email/drafts/${draft.id}/approve`, "POST", {});
                          await apiSend("/api/email/queue", "POST", { draftId: draft.id });
                        },
                        "Queued. Gmail sends it in the background.",
                      )
                    }
                    trigger={
                      <Button
                        size="sm"
                        disabled={
                          locked ||
                          queued?.status === "queued" ||
                          queued?.status === "sending" ||
                          busy === `gmail-${draft.id}`
                        }
                      >
                        {queued?.status === "sending"
                          ? "Sending…"
                          : queued?.status === "queued"
                            ? "Queued"
                            : busy === `gmail-${draft.id}`
                              ? "Queueing…"
                              : "Send via Gmail"}
                      </Button>
                    }
                  />
                  <ConfirmDialog
                    title="Send this email now?"
                    description={`It goes to ${draft.to} through SMTP. Sending cannot be undone.`}
                    confirmLabel="Send now"
                    onConfirm={() =>
                      run(
                        `send-${draft.id}`,
                        () => apiSend(`/api/email/drafts/${draft.id}/send`, "POST", {}),
                        "Email sent through SMTP.",
                      )
                    }
                    trigger={
                      <Button
                        size="sm"
                        disabled={locked || draft.status !== "approved" || busy === `send-${draft.id}`}
                      >
                        {busy === `send-${draft.id}` ? "Sending…" : "Send SMTP"}
                      </Button>
                    }
                  />
                  <ConfirmDialog
                    title="Delete this draft?"
                    description="The email is not sent. This cannot be undone."
                    confirmLabel="Delete draft"
                    onConfirm={() =>
                      run(`delete-${draft.id}`, () => apiSend(`/api/email/drafts/${draft.id}`, "DELETE"), "Draft removed")
                    }
                    trigger={
                      <Button size="sm" variant="ghost" disabled={locked || busy === `delete-${draft.id}`}>
                        Delete
                      </Button>
                    }
                  />
                </div>
              </article>
            );
          })
        )}
      </section>

      <section aria-labelledby="email-templates" className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="email-templates" className="text-title font-semibold">
            Templates
          </h2>
          <Button
            size="sm"
            variant="outline"
            disabled={busy === "template-new"}
            onClick={() => run("template-new", () => apiSend("/api/email/templates", "POST", STARTER), "Template added")}
          >
            New template
          </Button>
        </div>
        <p className="text-caption text-muted-foreground">
          Variables: <span className="font-mono">{"{{role}} {{company}} {{greeting}} {{name}} {{email}} {{phone}} {{skills}} {{links}} {{current}}"}</span>
          <span className="mt-1 block">
            Add a default for a value that can be missing: <span className="font-mono">{'{{greeting:"there"}}'}</span>
          </span>
        </p>
        {templates.map((template) => {
          const value = templateEdit(template);
          return (
            <article key={template.id} className="rounded-2xl bg-card px-5 py-4">
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-caption text-muted-foreground">Name</span>
                  <Input value={value.name} onChange={(event) => changeTemplate(template, { name: event.target.value })} />
                </label>
                <label className="space-y-1">
                  <span className="text-caption text-muted-foreground">Subject</span>
                  <Input
                    value={value.subject}
                    onChange={(event) => changeTemplate(template, { subject: event.target.value })}
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-caption text-muted-foreground">Body</span>
                  <textarea
                    value={value.body}
                    rows={7}
                    onChange={(event) => changeTemplate(template, { body: event.target.value })}
                    className="w-full rounded-xl bg-secondary px-3 py-2 text-label outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </label>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy === `template-save-${template.id}`}
                  onClick={() =>
                    run(
                      `template-save-${template.id}`,
                      () => apiSend(`/api/email/templates/${template.id}`, "PATCH", value),
                      "Template saved",
                    )
                  }
                >
                  Save
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={templates.length <= 1 || busy === `template-delete-${template.id}`}
                  onClick={() =>
                    run(
                      `template-delete-${template.id}`,
                      () => apiSend(`/api/email/templates/${template.id}`, "DELETE"),
                      "Template removed",
                    )
                  }
                >
                  Delete
                </Button>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
