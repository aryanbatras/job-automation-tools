"use client";

import * as React from "react";
import Link from "next/link";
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
import { Input } from "@/components/ui/input";
import { apiSend } from "@/lib/client/api";
import { useUiMode } from "@/components/mode-switch";

const MODES = [
  {
    id: "scrape",
    kind: "Manual",
    title: "Scrape",
    body: "Find and score jobs. Never opens an application form.",
  },
  {
    id: "posts",
    kind: "Manual",
    title: "Find posts",
    body: "Read recruiter posts and extract emails. Never opens a form.",
  },
  {
    id: "review",
    kind: "AI",
    title: "AI review",
    body: "Fill forms and stop at the review step for your approval.",
  },
  {
    id: "auto",
    kind: "AI",
    title: "Auto apply",
    body: "Submit LinkedIn Easy Apply within this run's cap. Hard stops still apply.",
  },
] as const;

type ModeId = (typeof MODES)[number]["id"];

export function RunStart({
  keywords,
  negatives = [],
  defaults,
  preflightReady,
}: {
  keywords: string[];
  negatives?: string[];
  defaults: { maxPerRun: number; maxPerDay: number };
  preflightReady: boolean;
}) {
  const router = useRouter();
  const uiMode = useUiMode();
  const choices = MODES.filter((item) => item.kind === (uiMode === "ai" ? "AI" : "Manual"));
  const [open, setOpen] = React.useState(false);
  const [mode, setMode] = React.useState<ModeId>(uiMode === "ai" ? "review" : "scrape");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [confirmed, setConfirmed] = React.useState(false);

  // A mode change replaces the choices, so the selection must follow.
  React.useEffect(() => {
    setMode(uiMode === "ai" ? "review" : "scrape");
    setConfirmed(false);
  }, [uiMode]);

  function openChange(next: boolean) {
    setOpen(next);
    if (next) {
      setMode(uiMode === "ai" ? "review" : "scrape");
      setError(null);
      setConfirmed(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    // The saved Filters tags are the only keyword source. The run copies them.
    const chosen = keywords.slice(0, 20);
    const excluded = negatives.slice(0, 30);
    setBusy(true);
    setError(null);
    try {
      const { run } = await apiSend<{ run: { id: string } }>("/api/runs", "POST", {
        mode,
        keywords: chosen,
        excludeWords: excluded,
        maxJobs: Number(form.get("maxJobs")) || defaults.maxPerRun,
        maxPages: Number(form.get("maxPages")) || 2,
        maxPosts: Number(form.get("maxPosts")) || 80,
        sinceDays: Number(form.get("sinceDays")) || 7,
        authorized: mode === "auto" && confirmed,
      });
      setOpen(false);
      toast.success("Run started");
      router.push(`/automation/runs/${run.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message.replaceAll("_", " ") : "Could not start the run.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={openChange}>
      <DialogTrigger asChild>
        <Button size="sm">Start run</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Start a run</DialogTitle>
          <DialogDescription>
            {uiMode === "ai"
              ? "The AI reads the saved search and decides each step. One run at a time."
              : "A manual run reads pages and records jobs. It never opens a form."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2">
            {choices.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setMode(item.id)}
                aria-pressed={mode === item.id}
                className={
                  mode === item.id
                    ? "rounded-2xl bg-accent px-4 py-3 text-left text-accent-foreground"
                    : "rounded-2xl bg-card px-4 py-3 text-left hover:bg-secondary"
                }
              >
                <span className="block text-micro font-mono uppercase opacity-60">{item.kind}</span>
                <span className="block text-label font-semibold">{item.title}</span>
                <span className="mt-1 block text-caption opacity-75">{item.body}</span>
              </button>
            ))}
          </div>

          <div className="space-y-1.5 rounded-xl bg-secondary px-4 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-label font-medium">Search tags</span>
              <Link href="/automation/linkedin" className="text-caption font-medium text-primary">
                Edit in Filters
              </Link>
            </div>
            <dl className="space-y-1.5 text-label">
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-caption text-muted-foreground">Keywords</dt>
                <dd className="min-w-0 break-words">
                  {keywords.length ? keywords.join(", ") : "None saved yet"}
                </dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-caption text-muted-foreground">Negatives</dt>
                <dd className="min-w-0 break-words">{negatives.length ? negatives.join(", ") : "None"}</dd>
              </div>
            </dl>
            <p className="text-caption text-muted-foreground">
              This run uses exactly these tags. To change them, open Filters on the LinkedIn page.
            </p>
            {keywords.length === 0 && (
              <p className="text-caption text-[var(--warn-ink)]">
                Add at least one keyword tag in Filters before you start a run.
              </p>
            )}
          </div>

          {mode === "posts" ? (
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-label text-muted-foreground">Max posts per keyword</span>
                <Input name="maxPosts" type="number" min={1} max={100} defaultValue={80} />
              </label>
              <label className="block space-y-1.5">
                <span className="text-label text-muted-foreground">Since (days)</span>
                <Input name="sinceDays" type="number" min={0} max={365} defaultValue={7} />
              </label>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-label text-muted-foreground">Max jobs</span>
                <Input name="maxJobs" type="number" min={1} max={500} defaultValue={defaults.maxPerRun} />
              </label>
              <label className="block space-y-1.5">
                <span className="text-label text-muted-foreground">Pages per keyword</span>
                <Input name="maxPages" type="number" min={1} max={10} defaultValue={2} />
              </label>
            </div>
          )}

          {mode === "auto" && (
            <div className="space-y-2 rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-label text-[var(--warn-ink)]">
              <p className="font-medium">Auto apply is LinkedIn only.</p>
              <p>
                This run may submit without a second approval, up to {defaults.maxPerRun} applications or the daily cap
                of {defaults.maxPerDay}. It stops on any unknown answer, sensitive field, red validation error, CAPTCHA,
                or ambiguous control. It never retries a submit.
              </p>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  className="mt-0.5"
                />
                <span>I authorize this run to submit LinkedIn Easy Apply applications.</span>
              </label>
            </div>
          )}

          {!preflightReady && ["review", "auto"].includes(mode) && (
            <p className="text-label text-[var(--bad-ink)]">
              Profile preflight is blocked. Finish onboarding in Profile first.
            </p>
          )}
          {error && <p className="text-label text-[var(--bad-ink)]">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || keywords.length === 0 || (mode === "auto" && !confirmed)}>
              {busy ? "Starting…" : "Start run"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
