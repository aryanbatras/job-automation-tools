"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, CheckCircle2, Clock3, EllipsisVertical, ThumbsDown, Trophy, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiSend } from "@/lib/client/api";

export function JobTrackerMenu({
  id,
  status,
  outcome,
  followUpAt,
  archivedAt,
  compact = false,
}: {
  id: string;
  status: string;
  outcome: string;
  followUpAt: string | null;
  archivedAt: string | null;
  compact?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);

  async function act(action: string, label: string) {
    setBusy(action);
    try {
      await apiSend(`/api/jobs/${id}/tracker`, "POST", { action });
      toast.success(label);
      setOpen(false);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Button
        size={compact ? "icon" : "sm"}
        variant={compact ? "ghost" : "outline"}
        onClick={() => setOpen(true)}
        aria-label="Tracker actions"
        className={compact ? "size-8 rounded-lg text-muted-foreground" : undefined}
      >
        <EllipsisVertical className="size-4" aria-hidden="true" />
        {!compact && "Track"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update this job</DialogTitle>
            <DialogDescription>These marks are yours. They do not run the engine.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 sm:grid-cols-2">
            {status !== "applied" && (
              <Button variant="outline" disabled={busy !== null} onClick={() => void act("applied", "Marked applied")}>
                <CheckCircle2 className="size-4" aria-hidden="true" />
                Applied
              </Button>
            )}
            <Button
              variant="outline"
              disabled={busy !== null}
              onClick={() =>
                void act(followUpAt ? "clear_follow_up" : "follow_up", followUpAt ? "Follow-up cleared" : "Follow-up set")
              }
            >
              <Clock3 className="size-4" aria-hidden="true" />
              {followUpAt ? "Clear follow-up" : "Follow-up"}
            </Button>
            <Button variant="outline" disabled={busy !== null} onClick={() => void act("interview", "Interview recorded")}>
              <Users className="size-4" aria-hidden="true" />
              Interview
            </Button>
            <Button variant="outline" disabled={busy !== null} onClick={() => void act("offer", "Offer recorded")}>
              <Trophy className="size-4" aria-hidden="true" />
              Offer
            </Button>
            <Button
              variant="outline"
              disabled={busy !== null || outcome === "rejected"}
              onClick={() => void act("rejected", "Rejected and archived")}
            >
              <ThumbsDown className="size-4" aria-hidden="true" />
              Rejected
            </Button>
            <Button
              variant="outline"
              disabled={busy !== null}
              onClick={() =>
                void act(archivedAt ? "unarchive" : "archive", archivedAt ? "Restored" : "Archived")
              }
            >
              {archivedAt ? (
                <ArchiveRestore className="size-4" aria-hidden="true" />
              ) : (
                <Archive className="size-4" aria-hidden="true" />
              )}
              {archivedAt ? "Restore" : "Archive"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
