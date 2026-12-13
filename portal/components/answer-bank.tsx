"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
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
import { Input, Textarea } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { apiSend } from "@/lib/client/api";

export interface AnswerEntry {
  id: string;
  label: string;
  value: string;
  source: string;
  status: string;
  sensitivity: string;
  domain: string | null;
  keywords: string[];
}

const STATUSES = ["answered", "prefer_not_to_disclose", "not_applicable"];

type Draft = {
  label: string;
  value: string;
  status: string;
  sensitivity: string;
  domain: string;
  keywords: string;
  source: string;
};

const EMPTY: Draft = {
  label: "",
  value: "",
  status: "answered",
  sensitivity: "none",
  domain: "",
  keywords: "",
  source: "portal",
};

export function AnswerBank({
  entries,
  defaultLabel = "",
}: {
  entries: AnswerEntry[];
  defaultLabel?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(Boolean(defaultLabel));
  const [editing, setEditing] = React.useState<AnswerEntry | null>(null);
  const [draft, setDraft] = React.useState<Draft>({ ...EMPTY, label: defaultLabel });
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  function openFor(entry?: AnswerEntry, label = "") {
    setEditing(entry ?? null);
    setDraft(
      entry
        ? {
            label: entry.label,
            value: entry.value,
            status: entry.status,
            sensitivity: entry.sensitivity,
            domain: entry.domain ?? "",
            keywords: entry.keywords.join(", "),
            source: entry.source,
          }
        : { ...EMPTY, label, source: "user confirmation" },
    );
    setError(null);
    setOpen(true);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("save");
    setError(null);
    const body = {
      label: draft.label,
      value: draft.value,
      source: draft.source || "portal",
      status: draft.status,
      sensitivity: draft.sensitivity || "none",
      domain: draft.domain || null,
      keywords: draft.keywords
        .split(",")
        .map((word) => word.trim())
        .filter(Boolean),
      confirmed: true,
    };
    try {
      if (editing) {
        await apiSend(`/api/profile/answers/${editing.id}?confirmed=true`, "PATCH", body);
        toast.success("Answer updated");
      } else {
        await apiSend("/api/profile/answers", "POST", body);
        toast.success("Answer added");
      }
      setOpen(false);
      setDraft(EMPTY);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message.replaceAll("_", " ") : "Could not save the answer.");
    } finally {
      setBusy(null);
    }
  }

  async function remove(id: string) {
    setBusy(id);
    try {
      await apiSend(`/api/profile/answers/${id}?confirmed=true`, "DELETE");
      toast.success("Answer removed");
      router.refresh();
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message.replaceAll("_", " ") : "Could not remove the answer.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-prose text-label text-muted-foreground">
          Confirmed answers only. A question without an entry stops the run. Add, edit, or remove any entry.
        </p>
        <Dialog
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) setEditing(null);
          }}
        >
          <DialogTrigger asChild>
            <Button size="sm" onClick={() => openFor()}>
              Add answer
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editing ? "Edit this answer" : "Add a confirmed answer"}</DialogTitle>
              <DialogDescription>The engine may use this exact value for a matching question.</DialogDescription>
            </DialogHeader>
            <form onSubmit={save} className="space-y-3">
              <label className="block space-y-1.5">
                <span className="text-label text-muted-foreground">Question</span>
                <Input
                  required
                  value={draft.label}
                  placeholder="How many years of experience with Java?"
                  onChange={(event) => setDraft((current) => ({ ...current, label: event.target.value }))}
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-label text-muted-foreground">Answer</span>
                <Textarea
                  rows={2}
                  value={draft.value}
                  disabled={draft.status !== "answered"}
                  onChange={(event) => setDraft((current) => ({ ...current, value: event.target.value }))}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-label text-muted-foreground">Status</span>
                  <SelectField
                    value={draft.status}
                    onChange={(event) => setDraft((current) => ({ ...current, status: event.target.value }))}
                    className="w-full"
                  >
                    {STATUSES.map((option) => (
                      <option key={option} value={option}>
                        {option.replaceAll("_", " ")}
                      </option>
                    ))}
                  </SelectField>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-label text-muted-foreground">Sensitivity</span>
                  <Input
                    value={draft.sensitivity}
                    onChange={(event) => setDraft((current) => ({ ...current, sensitivity: event.target.value }))}
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-label text-muted-foreground">Domain</span>
                  <Input
                    value={draft.domain}
                    placeholder="Optional"
                    onChange={(event) => setDraft((current) => ({ ...current, domain: event.target.value }))}
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-label text-muted-foreground">Keywords</span>
                  <Input
                    value={draft.keywords}
                    placeholder="Comma separated"
                    onChange={(event) => setDraft((current) => ({ ...current, keywords: event.target.value }))}
                  />
                </label>
              </div>
              <label className="block space-y-1.5">
                <span className="text-label text-muted-foreground">Source</span>
                <Input
                  value={draft.source}
                  onChange={(event) => setDraft((current) => ({ ...current, source: event.target.value }))}
                />
              </label>
              {error && <p className="text-label text-[var(--bad-ink)]">{error}</p>}
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={busy !== null}>
                  {busy === "save" ? "Saving…" : editing ? "Save answer" : "Add answer"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {entries.length === 0 ? (
        <p className="rounded-2xl bg-card px-5 py-4 text-label text-muted-foreground">No confirmed answers yet.</p>
      ) : (
        <ul className="divide-y divide-transparent">
          {entries.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 rounded-xl px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="break-words text-label font-medium">{entry.label}</p>
                <p className="mt-0.5 break-words text-label text-muted-foreground">
                  {entry.status === "answered" ? entry.value : entry.status.replaceAll("_", " ")}
                </p>
                <p className="mt-0.5 break-words font-mono text-micro text-muted-foreground">
                  {[entry.source, entry.domain, entry.keywords.join(", ")].filter(Boolean).join(" · ")}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => openFor(entry)}>
                  Edit
                </Button>
                <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => remove(entry.id)}>
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
