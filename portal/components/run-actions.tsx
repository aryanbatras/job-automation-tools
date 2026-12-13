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
import { Textarea } from "@/components/ui/input";
import { apiSend } from "@/lib/client/api";

// Modes that continue with one click. An agentic application run still needs
// the person's instruction, because the next step depends on their choice.
const FREE_RESUME_MODES = ["whatsapp", "scrape", "tracker", "profile"];

export function RunActions({
  id,
  status,
  mode,
  applicationId,
  resumable,
}: {
  id: string;
  status: string;
  mode: string;
  applicationId: string | null;
  resumable: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [resumeOpen, setResumeOpen] = React.useState(false);
  const [approveOpen, setApproveOpen] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [confirmed, setConfirmed] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function act(label: string, work: () => Promise<unknown>, after?: () => void) {
    setBusy(label);
    setError(null);
    try {
      await work();
      after?.();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message.replaceAll("_", " ") : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  const active = !["completed", "stopped", "failed", "interrupted"].includes(status);
  const continueOnly = resumable && FREE_RESUME_MODES.includes(mode);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {active && (
        <Button
          size="sm"
          variant="destructive"
          disabled={busy !== null}
          onClick={() => act("stop", () => apiSend(`/api/runs/${id}/stop`, "POST"))}
        >
          Stop run
        </Button>
      )}
      {continueOnly && (
        <Button
          size="sm"
          variant="outline"
          disabled={busy !== null}
          onClick={() => act("continue", () => apiSend(`/api/runs/${id}/resume`, "POST", { message: "" }))}
        >
          {busy === "continue" ? "Continuing…" : "Continue"}
        </Button>
      )}
      {resumable && !continueOnly && (
        <Button size="sm" variant="outline" onClick={() => setResumeOpen(true)}>
          Resume
        </Button>
      )}
      {status === "awaiting_approval" && applicationId && (
        <Button size="sm" onClick={() => setApproveOpen(true)}>
          Approve and submit
        </Button>
      )}

      <Dialog open={resumeOpen} onOpenChange={setResumeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Resume this run</DialogTitle>
            <DialogDescription>Send one instruction to the same agent session. The run continues from its cursor.</DialogDescription>
          </DialogHeader>
          <Textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            rows={4}
            placeholder="For example: I fixed the answer bank. Continue from the same job."
          />
          {error && <p className="text-label text-[var(--bad-ink)]">{error}</p>}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setResumeOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!message.trim() || busy !== null}
              onClick={() =>
                act(
                  "resume",
                  () => apiSend(`/api/runs/${id}/resume`, "POST", { message }),
                  () => setResumeOpen(false),
                )
              }
            >
              Resume run
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Approve and submit this application?</DialogTitle>
            <DialogDescription>
              This records your approval for exactly this application, then starts one submit run. It clicks Submit once
              and verifies the result.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-1 text-label text-muted-foreground">
            <li>Application: <span className="font-mono">{applicationId}</span></li>
            <li>One submit attempt. No retry.</li>
            <li>If the result cannot be verified, the application is recorded as submission unverified and blocks new runs.</li>
          </ul>
          <label className="flex items-start gap-2 text-label">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
              className="mt-0.5"
            />
            <span>I approve submitting this application.</span>
          </label>
          {error && <p className="text-label text-[var(--bad-ink)]">{error}</p>}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setApproveOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!confirmed || busy !== null}
              onClick={() =>
                act(
                  "approve",
                  () =>
                    apiSend(`/api/runs/${id}/approve`, "POST", {
                      confirmed: true,
                      applicationId,
                    }),
                  () => setApproveOpen(false),
                )
              }
            >
              Approve and submit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
