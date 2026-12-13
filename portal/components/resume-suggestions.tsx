"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiSend, copyText } from "@/lib/client/api";

export function ResumeUpload({
  draft,
}: {
  draft: { sourceName: string; sourcePath?: string | null; characters: number; extractedAt: string } | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const input = React.useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append("file", file);
    try {
      const response = await fetch("/api/profile/resume", { method: "POST", body: form });
      const payload = await response.json();
      if (!response.ok) throw new Error(String(payload?.error ?? "upload_failed"));
      toast.success(`Extracted ${payload.characters} characters`);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message.replaceAll("_", " ") : "Could not read the resume.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={input}
          type="file"
          accept=".pdf,.docx,.txt"
          aria-label="Resume file"
          className="text-label"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
          }}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !draft}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              const { run } = await apiSend<{ run: { id: string } }>("/api/profile/suggestions", "POST", {});
              toast.success("Suggestion run started");
              router.push(`/automation/runs/${run.id}`);
            } catch (caught) {
              setError(caught instanceof Error ? caught.message.replaceAll("_", " ") : "Could not start the run.");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Working…" : "Suggest from resume"}
        </Button>
      </div>
      <p className="text-caption text-muted-foreground" suppressHydrationWarning>
        {draft
          ? `${draft.sourceName} · ${draft.characters.toLocaleString()} characters · extracted ${new Date(draft.extractedAt).toLocaleString()}`
          : "PDF, DOCX, or TXT. 20 MiB maximum. A scanned PDF needs OCR before upload."}
      </p>
      {draft?.sourcePath && (
        <p className="break-all font-mono text-caption text-muted-foreground">File read: {draft.sourcePath}</p>
      )}
      {error && <p className="text-label text-[var(--bad-ink)]">{error}</p>}
    </div>
  );
}

export function ResumeView({
  draft,
}: {
  draft: {
    sourceName: string;
    sourcePath: string | null;
    format: string;
    characters: number;
    extractedAt: string;
    text: string;
  };
}) {
  return (
    <section className="min-w-0 rounded-2xl bg-card px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-title font-semibold">Parsed resume</h2>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            void copyText(draft.text).then((ok) =>
              ok ? toast.success("Resume text copied") : toast.error("Clipboard is blocked in this browser"),
            );
          }}
        >
          Copy text
        </Button>
      </div>
      <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-label sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-caption text-muted-foreground">Picked file</dt>
          <dd className="break-words">{draft.sourceName}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-caption text-muted-foreground">Read from</dt>
          <dd className="break-all font-mono text-caption">{draft.sourcePath ?? "path not recorded"}</dd>
        </div>
        <div>
          <dt className="text-caption text-muted-foreground">Format</dt>
          <dd className="uppercase">{draft.format}</dd>
        </div>
        <div>
          <dt className="text-caption text-muted-foreground">Parsed</dt>
          <dd suppressHydrationWarning>
            {draft.characters.toLocaleString()} characters · {new Date(draft.extractedAt).toLocaleString()}
          </dd>
        </div>
      </dl>
      <pre className="mt-3 max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-xl bg-secondary px-4 py-3 text-caption leading-5">
        {draft.text || "No text was extracted."}
      </pre>
    </section>
  );
}

export function SuggestionActions({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);

  async function review(action: "accept" | "reject") {
    setBusy(true);
    try {
      await apiSend(`/api/profile/suggestions/${id}/${action}`, "POST");
      toast.success(action === "accept" ? "Suggestion accepted" : "Suggestion rejected");
      router.refresh();
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message.replaceAll("_", " ") : "Could not review the suggestion.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex gap-1">
      <Button size="sm" variant="outline" disabled={busy} onClick={() => review("accept")}>
        Accept
      </Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => review("reject")}>
        Reject
      </Button>
    </div>
  );
}
