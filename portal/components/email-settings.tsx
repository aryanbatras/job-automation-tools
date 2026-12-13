"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusDot } from "@/components/status-dot";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { renderTemplate, unfilledPlaceholders } from "@/lib/render-template";
import { apiSend } from "@/lib/client/api";
import { formatRelative } from "@/lib/utils";

interface Config {
  configured: boolean;
  smtpEnabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  fromName: string;
  fromEmail: string;
  hasPass: boolean;
}

interface Template {
  id: string;
  name: string;
  subject: string;
  body: string;
}

interface QueueItem {
  id: string;
  to: string;
  subject: string;
  status: string;
  createdAt: string;
  endedAt: string | null;
  error: string | null;
}

const VARIABLES: [string, string][] = [
  ["role", "Job title, or Role: line from the message"],
  ["company", "Job company, or the company named in the message"],
  ["greeting", "Company team, or “there”"],
  ["name", "Preferred name, else legal name"],
  ["email", "Confirmed contact email"],
  ["phone", "Confirmed phone"],
  ["skills", "First few confirmed skills, comma separated"],
  ["links", "LinkedIn, GitHub, portfolio URLs"],
  ["current", "Current role and company"],
];

// Sample values show how a template reads before a real draft exists. They are
// not sent anywhere.
const SAMPLE: Record<string, string> = {
  role: "Backend Developer",
  company: "Acme",
  greeting: "Acme team",
  name: "Your Name",
  email: "you@example.com",
  phone: "+91 00000 00000",
  skills: "Java, Spring, PostgreSQL",
  links: "linkedin.com/in/you · github.com/you",
  current: "Software Engineer at Example",
};

function TemplatePreview({ subject, body }: { subject: string; body: string }) {
  const renderedSubject = renderTemplate(subject, SAMPLE);
  const renderedBody = renderTemplate(body, SAMPLE);
  const missing = unfilledPlaceholders(`${renderedSubject}\n${renderedBody}`);
  return (
    <div className="mt-2 rounded-xl bg-background px-3 py-2">
      <p className="text-caption text-muted-foreground">Preview with sample values</p>
      <p className="mt-1 break-words text-label font-medium">{renderedSubject}</p>
      <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-label text-muted-foreground">
        {renderedBody}
      </pre>
      {missing.length > 0 ? (
        <p className="mt-2 text-caption text-[var(--warn-ink)]">
          No value and no default: {missing.join(", ")}. A send waits until each one has a default.
        </p>
      ) : (
        <p className="mt-2 text-caption text-[var(--good-ink)]">Every placeholder has a value or a default.</p>
      )}
    </div>
  );
}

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

export function EmailSettings({
  initial,
  templates: initialTemplates,
  resume,
  queue,
}: {
  initial: Config;
  templates: Template[];
  resume: { path: string | null; name: string };
  queue: QueueItem[];
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [smtp, setSmtp] = React.useState(initial.smtpEnabled);
  const [form, setForm] = React.useState({
    fromName: initial.fromName,
    fromEmail: initial.fromEmail,
    host: initial.host || "smtp.gmail.com",
    port: initial.port || 465,
    secure: initial.secure,
    user: initial.user,
    pass: "",
  });
  const [templates, setTemplates] = React.useState(initialTemplates);
  const [templateEdits, setTemplateEdits] = React.useState<Record<string, { name: string; subject: string; body: string }>>({});

  const edit = (template: Template) =>
    templateEdits[template.id] ?? { name: template.name, subject: template.subject, body: template.body };
  const change = (template: Template, patch: Partial<{ name: string; subject: string; body: string }>) =>
    setTemplateEdits((current) => ({ ...current, [template.id]: { ...edit(template), ...patch } }));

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

  function saveConfig() {
    void run(
      "config",
      () =>
        apiSend("/api/email/config", "PUT", {
          smtpEnabled: smtp,
          fromName: form.fromName,
          fromEmail: form.fromEmail,
          host: form.host,
          port: form.port,
          secure: form.secure,
          user: form.user,
          pass: form.pass,
        }),
      smtp ? "Email account saved" : "Email identity saved",
    );
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-card px-5 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-title font-semibold">How email sends</h2>
          <StatusDot tone={resume.path ? "good" : "warn"}>{resume.path ? `resume: ${resume.name}` : "no resume"}</StatusDot>
        </div>
        <p className="mt-1 max-w-prose text-label text-muted-foreground">
          Default: the portal opens Gmail in the Chrome profile you already use and sends one draft at a time in the
          background. No SMTP, no app password, no separate inbox.
        </p>
        <p className="mt-1 text-caption text-muted-foreground">
          Drafts live on each job. This page only sets the identity, the optional SMTP fallback, and the templates.
        </p>
      </section>

      <section className="rounded-2xl bg-card px-5 py-4">
        <h2 className="text-title font-semibold">From</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className="text-label text-muted-foreground">From name</span>
            <Input value={form.fromName} onChange={(event) => setForm({ ...form, fromName: event.target.value })} />
          </label>
          <label className="space-y-1.5">
            <span className="text-label text-muted-foreground">From email</span>
            <Input
              type="email"
              value={form.fromEmail}
              placeholder="defaults to your Gmail account"
              onChange={(event) => setForm({ ...form, fromEmail: event.target.value })}
            />
          </label>
        </div>

        <label className="mt-3 flex items-start gap-2 text-label">
          <input type="checkbox" checked={smtp} onChange={(event) => setSmtp(event.target.checked)} className="mt-0.5" />
          <span>
            Use an SMTP server instead of Gmail in Chrome.
            <span className="block text-caption text-muted-foreground">
              Optional. Needs an app password. Gmail browser send stays the default when this is off.
            </span>
          </span>
        </label>

        {smtp && (
          <div className="mt-3 grid gap-3 rounded-xl bg-secondary px-4 py-3 sm:grid-cols-2">
            <label className="space-y-1.5">
              <span className="text-label text-muted-foreground">SMTP host</span>
              <Input value={form.host} onChange={(event) => setForm({ ...form, host: event.target.value })} />
            </label>
            <label className="space-y-1.5">
              <span className="text-label text-muted-foreground">Port</span>
              <Input
                type="number"
                value={form.port}
                onChange={(event) => setForm({ ...form, port: Number(event.target.value) })}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-label text-muted-foreground">User</span>
              <Input type="email" value={form.user} onChange={(event) => setForm({ ...form, user: event.target.value })} />
            </label>
            <label className="space-y-1.5">
              <span className="text-label text-muted-foreground">Password / app password</span>
              <Input
                type="password"
                value={form.pass}
                placeholder={initial.hasPass ? "stored — leave blank to keep" : "app password"}
                autoComplete="new-password"
                onChange={(event) => setForm({ ...form, pass: event.target.value })}
              />
            </label>
            <label className="flex items-center gap-2 text-label sm:col-span-2">
              <input
                type="checkbox"
                checked={form.secure}
                onChange={(event) => setForm({ ...form, secure: event.target.checked })}
              />
              TLS on connect (port 465)
            </label>
          </div>
        )}

        <div className="mt-3 flex justify-end">
          <Button disabled={busy === "config"} onClick={saveConfig}>
            {busy === "config" ? "Saving…" : "Save email settings"}
          </Button>
        </div>
      </section>

      <section className="rounded-2xl bg-card px-5 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-title font-semibold">Templates</h2>
          <Button
            size="sm"
            variant="outline"
            disabled={busy === "template-new"}
            onClick={async () => {
              setBusy("template-new");
              try {
                const created = await apiSend<{ template: Template }>("/api/email/templates", "POST", STARTER);
                setTemplates((current) => [...current, created.template]);
                toast.success("Template added");
                router.refresh();
              } catch (error) {
                toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not add the template");
              } finally {
                setBusy(null);
              }
            }}
          >
            New template
          </Button>
        </div>
        <p className="mt-1 max-w-prose text-caption text-muted-foreground">
          A draft uses one template at creation. Placeholders are filled from the job and your confirmed profile.
          Add a default in quotes for a value that can be missing: <span className="font-mono">{'{{greeting:"there"}}'}</span>{" "}
          shows &quot;there&quot; when the company team is unknown. Without a default, a missing value stays visible as{" "}
          <span className="font-mono">{"{{key}}"}</span> and sending is blocked. Subject and body are required; one template must always remain.
        </p>

        <dl className="mt-3 grid gap-x-4 gap-y-1 rounded-xl bg-secondary px-4 py-3 text-caption sm:grid-cols-2">
          {VARIABLES.map(([key, description]) => (
            <div key={key} className="flex gap-2">
              <dt className="w-24 shrink-0 font-mono text-foreground">{`{{${key}}}`}</dt>
              <dd className="min-w-0 text-muted-foreground">{description}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-3 space-y-3">
          {templates.map((template) => {
            const value = edit(template);
            return (
              <article key={template.id} className="rounded-xl bg-secondary px-4 py-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="text-caption text-muted-foreground">Name</span>
                    <Input value={value.name} onChange={(event) => change(template, { name: event.target.value })} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-caption text-muted-foreground">Subject</span>
                    <Input value={value.subject} onChange={(event) => change(template, { subject: event.target.value })} />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-caption text-muted-foreground">Body</span>
                    <textarea
                      value={value.body}
                      rows={8}
                      onChange={(event) => change(template, { body: event.target.value })}
                      className="w-full rounded-xl bg-background px-3 py-2 text-label outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </label>
                </div>
                <TemplatePreview subject={value.subject} body={value.body} />
                <div className="mt-2 flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy === `template-save-${template.id}`}
                    onClick={() =>
                      void run(
                        `template-save-${template.id}`,
                        async () => {
                          await apiSend(`/api/email/templates/${template.id}`, "PATCH", value);
                          setTemplates((current) =>
                            current.map((item) => (item.id === template.id ? { ...item, ...value } : item)),
                          );
                        },
                        "Template saved",
                      )
                    }
                  >
                    Save
                  </Button>
                  <ConfirmDialog
                    title="Delete this template?"
                    description="A draft made from it keeps its own text. One template must always remain."
                    confirmLabel="Delete template"
                    onConfirm={() =>
                      run(
                        `template-delete-${template.id}`,
                        async () => {
                          await apiSend(`/api/email/templates/${template.id}`, "DELETE");
                          setTemplates((current) => current.filter((item) => item.id !== template.id));
                        },
                        "Template removed",
                      )
                    }
                    trigger={
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={templates.length <= 1 || busy === `template-delete-${template.id}`}
                      >
                        Delete
                      </Button>
                    }
                  />
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl bg-card px-5 py-4">
        <h2 className="text-title font-semibold">Send queue</h2>
        {queue.length === 0 ? (
          <p className="mt-2 text-label text-muted-foreground">Nothing queued. Send a draft from its job page.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border">
            {queue.slice(0, 8).map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-label">
                <StatusDot tone={item.status === "sent" ? "good" : item.status === "failed" ? "bad" : "warn"}>
                  {item.status}
                </StatusDot>
                <span className="min-w-0 flex-1 truncate">{item.subject}</span>
                <span className="font-mono text-caption text-muted-foreground">{item.to}</span>
                <span className="text-caption text-muted-foreground">{formatRelative(item.endedAt ?? item.createdAt)}</span>
                {item.error && <span className="w-full text-caption text-[var(--bad-ink)]">{item.error}</span>}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-caption text-muted-foreground">
          One send at a time. A failed item is never retried automatically; check Gmail Sent first.
        </p>
      </section>
    </div>
  );
}
