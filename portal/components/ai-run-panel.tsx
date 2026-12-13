"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiGet, apiSend } from "@/lib/client/api";

interface RunView {
  id: string;
  mode: string;
  status: string;
}

const ACTIVE = ["starting", "running", "waiting_for_mcp", "paused", "awaiting_approval"];

/**
 * The chat shows only run controls. Logs and transcripts stay on the run page,
 * never in the conversation.
 */
export function AiRunPanel({ compact = false }: { compact?: boolean }) {
  const [run, setRun] = React.useState<RunView | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [autoOpen, setAutoOpen] = React.useState(false);
  const [confirmed, setConfirmed] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const body = await apiGet<{ items: RunView[] }>("/api/runs?limit=8");
      const items = (Array.isArray(body.items) ? body.items : []).filter(
        (item) => item.mode === "review" || item.mode === "auto",
      );
      setRun((current) => {
        if (current && ACTIVE.includes(current.status)) return current;
        return items.find((item) => ACTIVE.includes(item.status)) ?? items[0] ?? null;
      });
    } catch {
      // The chat still works without the run list.
    }
  }, []);

  React.useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 15_000);
    return () => clearInterval(timer);
  }, [load]);

  const live = Boolean(run && ACTIVE.includes(run.status));

  async function start(mode: "review" | "auto", allowSubmit = false) {
    setBusy(mode);
    try {
      const body = await apiSend<{ run: RunView }>("/api/runs", "POST", {
        mode,
        keywords: [],
        authorized: mode === "auto" && allowSubmit,
      });
      setRun(body.run);
      setAutoOpen(false);
      setConfirmed(false);
      toast.success(mode === "auto" ? "Auto apply run started" : "AI review run started");
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not start the run");
    } finally {
      setBusy(null);
    }
  }

  async function stop() {
    if (!run) return;
    setBusy("stop");
    try {
      await apiSend(`/api/runs/${run.id}/stop`, "POST");
      toast.message("Run stopped.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not stop the run");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-white/5 px-2.5 py-2">
      <button
        type="button"
        disabled={busy !== null || live}
        onClick={() => void start("review")}
        className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-label text-white/85 hover:bg-white/20 disabled:opacity-50"
      >
        <Play className="size-3.5" aria-hidden="true" />
        AI review
      </button>
      <button
        type="button"
        disabled={busy !== null || live}
        onClick={() => setAutoOpen(true)}
        className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-label text-white/85 hover:bg-white/20 disabled:opacity-50"
      >
        <Play className="size-3.5" aria-hidden="true" />
        Auto apply
      </button>
      {live && (
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void stop()}
          className="inline-flex items-center gap-1 rounded-full bg-[#f0ca71] px-3 py-1.5 text-label text-[#241a05] hover:opacity-90 disabled:opacity-50"
        >
          <Square className="size-3 fill-current" aria-hidden="true" />
          Stop run
        </button>
      )}
      {run && (
        <Link
          href={`/automation/runs/${run.id}`}
          className="ml-auto inline-flex items-center rounded-full px-3 py-1.5 text-label text-white/70 hover:text-white"
        >
          {live ? "Open live run" : "Open last run"}
        </Link>
      )}

      <Dialog open={autoOpen} onOpenChange={setAutoOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start an auto apply run?</DialogTitle>
            <DialogDescription>
              The AI reads each job, compares it with your profile, and submits LinkedIn Easy Apply within the cap. It
              stops on any unknown answer, red error, or CAPTCHA.
            </DialogDescription>
          </DialogHeader>
          <label className="flex items-start gap-2 text-label">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
              className="mt-0.5"
            />
            <span>I authorize this run to submit LinkedIn Easy Apply applications.</span>
          </label>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAutoOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!confirmed || busy !== null} onClick={() => void start("auto", true)}>
              {busy === "auto" ? "Starting…" : "Start auto apply"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
