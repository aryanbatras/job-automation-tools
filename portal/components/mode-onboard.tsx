"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiSend } from "@/lib/client/api";

const MODES = [
  { id: "scrape", title: "Scrape", body: "Find and score jobs. Never opens an application form." },
  { id: "review", title: "AI review", body: "Fill forms and stop at the review step for your approval." },
  { id: "auto", title: "Auto apply", body: "Submit LinkedIn Easy Apply within the run cap. Hard stops still apply." },
] as const;

export function ModeOnboard({ open: initialOpen, defaultMode }: { open: boolean; defaultMode: string }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(initialOpen);
  const [mode, setMode] = React.useState(defaultMode);
  const [busy, setBusy] = React.useState(false);

  async function save() {
    setBusy(true);
    try {
      await apiSend("/api/settings", "PATCH", { defaultMode: mode, onboarded: true });
      setOpen(false);
      toast.success("Default mode saved");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not save the mode");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>How should the engine work?</DialogTitle>
          <DialogDescription>
            Pick a default mode. You can change it any time in Settings and override it per run.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 sm:grid-cols-3">
          {MODES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={mode === item.id}
              onClick={() => setMode(item.id)}
              className={
                mode === item.id
                  ? "rounded-2xl bg-accent px-4 py-3 text-left text-accent-foreground"
                  : "rounded-2xl bg-card px-4 py-3 text-left hover:bg-secondary"
              }
            >
              <span className="block text-label font-semibold">{item.title}</span>
              <span className="mt-1 block text-caption opacity-75">{item.body}</span>
            </button>
          ))}
        </div>
        <p className="text-caption text-muted-foreground">
          Text the agent reads may be processed by the configured model provider.
        </p>
        <DialogFooter>
          <Button disabled={busy} onClick={save}>
            {busy ? "Saving…" : "Use this mode"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
