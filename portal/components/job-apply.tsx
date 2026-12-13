"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Bot, Check, ExternalLink, Hand, MousePointerClick } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiSend } from "@/lib/client/api";

export function JobApply({
  id,
  url,
  source,
  easyApply,
  status,
  aiAvailable,
}: {
  id: string;
  url: string;
  source: string;
  easyApply: boolean;
  status: string;
  aiAvailable: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [authorized, setAuthorized] = React.useState(false);
  const applied = status === "applied";
  const linkedinReady = source === "linkedin" && easyApply;

  async function act(label: string, work: () => Promise<unknown>) {
    setBusy(label);
    try {
      await work();
      toast.success(label);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  async function start(mode: "review" | "auto") {
    setBusy(mode);
    try {
      await apiSend(`/api/jobs/${id}/apply`, "POST", {
        mode,
        authorized: mode === "auto" ? authorized : undefined,
      });
      toast.success(mode === "auto" ? "Authorized run started" : "Review run started");
      router.push("/automation/runs");
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not start the run");
      setBusy(null);
    }
  }

  return (
    <>
      <Button size="sm" variant={applied ? "outline" : "default"} onClick={() => setOpen(true)}>
        {applied ? (
          <>
            <Check className="size-4" aria-hidden="true" />
            Applied
          </>
        ) : (
          "Apply"
        )}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{applied ? "Application recorded" : "How do you want to apply?"}</DialogTitle>
            <DialogDescription>
              Pick the level of automation. The engine never submits without an approval unless you authorize it
              below.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <section className="rounded-xl bg-secondary px-4 py-3">
              <div className="flex items-start gap-3">
                <Hand className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-label font-semibold">Manual</p>
                  <p className="text-caption text-muted-foreground">
                    Open the listing and apply yourself. Record it here when done.
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button asChild size="sm" variant="outline" disabled={!url}>
                    <a href={url} target="_blank" rel="noreferrer">
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                      Open
                    </a>
                  </Button>
                  {!applied && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy !== null}
                      onClick={() =>
                        void act("Marked applied", () =>
                          apiSend(`/api/jobs/${id}/tracker`, "POST", { action: "applied" }),
                        )
                      }
                    >
                      Mark applied
                    </Button>
                  )}
                </div>
              </div>
            </section>

            <section className="rounded-xl bg-secondary px-4 py-3">
              <div className="flex items-start gap-3">
                <MousePointerClick className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-label font-semibold">Assisted</p>
                  <p className="text-caption text-muted-foreground">
                    The engine fills the form and stops at review. You check and submit.
                  </p>
                  {!linkedinReady && (
                    <p className="mt-1 text-caption text-[var(--bad-ink)]">
                      Only LinkedIn Easy Apply jobs have an assisted workflow right now.
                    </p>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!linkedinReady || applied || busy !== null}
                  onClick={() => void start("review")}
                >
                  {busy === "review" ? "Starting…" : "Start review"}
                </Button>
              </div>
            </section>

            <section className="rounded-xl bg-secondary px-4 py-3">
              <div className="flex items-start gap-3">
                <Bot className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-label font-semibold">AI automated</p>
                  <p className="text-caption text-muted-foreground">
                    The agent submits within the caps. One attempt, verified after.
                  </p>
                  {!aiAvailable && (
                    <p className="mt-1 text-caption text-[var(--bad-ink)]">
                      Disabled: Playwright MCP is not configured. Add it in Settings → MCP.
                    </p>
                  )}
                  {aiAvailable && !linkedinReady && (
                    <p className="mt-1 text-caption text-[var(--bad-ink)]">
                      Disabled: LinkedIn Easy Apply only.
                    </p>
                  )}
                  {aiAvailable && linkedinReady && !applied && (
                    <label className="mt-2 flex items-start gap-2 text-caption">
                      <input
                        type="checkbox"
                        checked={authorized}
                        onChange={(event) => setAuthorized(event.target.checked)}
                        className="mt-0.5"
                      />
                      <span>I authorize this run to submit one application for this job.</span>
                    </label>
                  )}
                </div>
                <Button
                  size="sm"
                  disabled={!aiAvailable || !linkedinReady || applied || !authorized || busy !== null}
                  onClick={() => void start("auto")}
                >
                  {busy === "auto" ? "Starting…" : "Start AI"}
                </Button>
              </div>
            </section>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
