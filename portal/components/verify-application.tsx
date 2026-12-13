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
import { Textarea } from "@/components/ui/input";
import { apiSend } from "@/lib/client/api";

export function VerifyApplication({
  id,
  canRunEngine,
  blocked,
}: {
  id: string;
  canRunEngine: boolean;
  blocked: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [evidence, setEvidence] = React.useState("");
  const [confirmed, setConfirmed] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function run(work: () => Promise<unknown>, done: () => void) {
    setBusy(true);
    setError(null);
    try {
      await work();
      done();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message.replaceAll("_", " ") : "Verification failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {canRunEngine && (
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await apiSend(`/api/applications/${id}/verify`, "POST", { mode: "engine" });
              toast.success("Verification run started");
              router.push("/automation/runs");
            }, () => undefined)
          }
        >
          Verify in browser
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button size="sm" disabled={!blocked}>
            Record verification
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record verification</DialogTitle>
            <DialogDescription>
              Check the Applied list on LinkedIn first. Paste the exact evidence you saw. This does not submit anything.
            </DialogDescription>
          </DialogHeader>
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Evidence</span>
            <Textarea
              value={evidence}
              onChange={(event) => setEvidence(event.target.value)}
              rows={3}
              placeholder="Applied · Software Engineer at Acme · 29 Nov 2026"
            />
          </label>
          <label className="flex items-start gap-2 text-label">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
              className="mt-0.5"
            />
            <span>I saw this job in the Applied list. The evidence above is exact.</span>
          </label>
          {error && <p className="text-label text-[var(--bad-ink)]">{error}</p>}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!confirmed || evidence.trim().length < 10 || busy}
              onClick={() =>
                run(
                  () =>
                    apiSend(`/api/applications/${id}/verify`, "POST", {
                      confirmed: true,
                      evidence,
                      result: "submitted",
                    }),
                  () => setOpen(false),
                )
              }
            >
              Save verification
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
