"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, Mail, Send, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiSend, copyText } from "@/lib/client/api";

export function CopyEmails({ commaSeparated }: { commaSeparated: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <Input
        readOnly
        value={commaSeparated}
        aria-label="All kept emails, comma separated"
        placeholder="No emails yet"
        className="h-10 min-w-0 flex-1 rounded-xl font-mono text-caption sm:h-9"
      />
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="h-10 w-full sm:h-9 sm:w-auto"
        disabled={!commaSeparated}
        onClick={async () => {
          if (await copyText(commaSeparated)) {
            setCopied(true);
            setTimeout(() => setCopied(false), 1400);
          }
        }}
      >
        <Copy className="size-4" aria-hidden="true" />
        {copied ? "Copied" : "Copy all emails"}
      </Button>
    </div>
  );
}

export function FinderActions({
  kept,
  queued,
  templates,
  previews,
}: {
  kept: number;
  queued: number;
  templates: { id: string; name: string }[];
  previews: Record<string, { subject: string; body: string }>;
}) {
  const router = useRouter();
  const [templateId, setTemplateId] = React.useState(templates[0]?.id ?? "");
  const [busy, setBusy] = React.useState<"queue" | "run" | null>(null);
  const preview = previews[templateId];
  // A run needs at least one queued email and one template.
  const canRun = queued > 0 && Boolean(templateId);

  async function queue() {
    setBusy("queue");
    try {
      const result = await apiSend<{ queued: number }>("/api/job-finder/queue", "POST", {});
      toast.success(`${result.queued} email${result.queued === 1 ? "" : "s"} queued`);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not queue emails.");
    } finally {
      setBusy(null);
    }
  }

  async function startEmailRun() {
    setBusy("run");
    try {
      const { run } = await apiSend<{ run: { id: string } }>("/api/runs", "POST", {
        mode: "email-send",
        templateId,
      });
      toast.success("Drafts created. Approve each one before it is sent.");
      router.push(`/automation/runs/${run.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not start the run.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-card px-5 py-4">
        <p className="flex items-center gap-2 text-label font-semibold">
          <Mail className="size-4" aria-hidden="true" />
          One template for every email
        </p>
        {templates.length > 0 ? (
          <>
            <label className="mt-3 block space-y-1.5">
              <span className="text-label text-muted-foreground">Template</span>
              <select
                value={templateId}
                onChange={(event) => setTemplateId(event.target.value)}
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-label"
              >
                {templates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                  </option>
                ))}
              </select>
            </label>
            {preview && (
              <div className="mt-3 rounded-xl bg-secondary/50 px-3 py-2">
                <p className="truncate text-label font-medium">{preview.subject}</p>
                <pre className="mt-2 line-clamp-6 overflow-hidden whitespace-pre-wrap font-mono text-caption leading-relaxed text-foreground/75">
                  {preview.body}
                </pre>
              </div>
            )}
          </>
        ) : (
          <p className="mt-2 text-label text-muted-foreground">Create a template in Settings → Email first.</p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-10 w-full sm:h-9 sm:w-auto"
            onClick={queue}
            disabled={busy !== null || kept === 0}
          >
            <UserPlus className="size-4" aria-hidden="true" />
            {busy === "queue" ? "Queuing…" : `Queue ${kept} for email`}
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-10 w-full sm:h-9 sm:w-auto"
            onClick={startEmailRun}
            disabled={busy !== null || !canRun}
          >
            <Send className="size-4" aria-hidden="true" />
            {busy === "run" ? "Creating drafts…" : `Create ${queued} draft${queued === 1 ? "" : "s"}`}
          </Button>
        </div>
        <p className="mt-2 text-caption text-muted-foreground">
          Drafts wait for your approval. Nothing sends without it.
        </p>
      </div>
    </div>
  );
}
