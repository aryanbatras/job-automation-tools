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
} from "@/components/ui/dialog";
import { apiSend } from "@/lib/client/api";

export function JobActions({
  id,
  source,
  easyApply,
  status,
}: {
  id: string;
  source: string;
  easyApply: boolean;
  status: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [autoOpen, setAutoOpen] = React.useState(false);
  const [confirmed, setConfirmed] = React.useState(false);

  async function act(label: string, work: () => Promise<unknown>) {
    setBusy(label);
    try {
      await work();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  const review = () =>
    act("review", async () => {
      await apiSend(`/api/jobs/${id}/apply`, "POST", { mode: "review" });
      toast.success("Review run started");
      router.push("/automation/runs");
    });

  const auto = () =>
    act("auto", async () => {
      await apiSend(`/api/jobs/${id}/apply`, "POST", { mode: "auto", authorized: true });
      setAutoOpen(false);
      toast.success("Authorized auto run started");
      router.push("/automation/runs");
    });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" onClick={review} disabled={busy !== null || source !== "linkedin" || !easyApply}>
        Start review
      </Button>
      {source === "linkedin" && easyApply && (
        <Button size="sm" variant="outline" onClick={() => setAutoOpen(true)} disabled={busy !== null}>
          Start auto
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        disabled={busy !== null || status === "skipped"}
        onClick={() =>
          act("skip", async () => {
            await apiSend(`/api/jobs/${id}`, "PATCH", { status: "skipped" });
            toast.success("Job skipped");
          })
        }
      >
        Skip
      </Button>

      <Dialog open={autoOpen} onOpenChange={setAutoOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start an authorized auto run?</DialogTitle>
            <DialogDescription>
              This run may submit this LinkedIn Easy Apply application without a second approval. One
              job in flight, one submit attempt, verified after.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-2 text-label text-muted-foreground">
            <li>Scope: LinkedIn Easy Apply only.</li>
            <li>Stops on any unknown answer, sensitive field, red validation error, CAPTCHA, or ambiguous control.</li>
            <li>No retry after a submit attempt.</li>
            <li>Daily and per-run caps still apply.</li>
          </ul>
          <label className="flex items-start gap-2 text-label">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
              className="mt-0.5"
            />
            <span>I authorize this run to submit one application for this job.</span>
          </label>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAutoOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!confirmed || busy !== null} onClick={auto}>
              Authorize and start
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
