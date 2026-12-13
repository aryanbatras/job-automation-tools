"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { JobEdit } from "@/components/job-edit";
import { JobTrackerMenu } from "@/components/job-tracker-menu";
import { apiSend } from "@/lib/client/api";

interface RowJob {
  id: string;
  title: string;
  company: string;
  location: string;
  description?: string;
  notes?: string;
  status: string;
  outcome: string;
  followUpAt: string | null;
  archivedAt: string | null;
}

const iconClass =
  "grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-40";

export function JobRowActions({ job }: { job: RowJob }) {
  const router = useRouter();
  const pathname = usePathname();
  const [busy, setBusy] = React.useState<string | null>(null);

  async function act(label: string, work: () => Promise<unknown>, note: string) {
    setBusy(label);
    try {
      await work();
      toast.success(note);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex items-center gap-0.5">
      <JobTrackerMenu
        id={job.id}
        status={job.status}
        outcome={job.outcome}
        followUpAt={job.followUpAt}
        archivedAt={job.archivedAt}
        compact
      />
      <JobEdit
        job={{ ...job, description: job.description ?? "", notes: job.notes ?? "" }}
        trigger={
          <button type="button" className={iconClass} aria-label={`Edit ${job.title || job.id}`}>
            <Pencil className="size-4" aria-hidden="true" />
          </button>
        }
      />
      <button
        type="button"
        className={iconClass}
        aria-label={job.archivedAt ? `Unarchive ${job.title || job.id}` : `Archive ${job.title || job.id}`}
        disabled={busy !== null}
        onClick={() =>
          void act(
            "archive",
            () => apiSend(`/api/jobs/${job.id}/tracker`, "POST", { action: job.archivedAt ? "unarchive" : "archive" }),
            job.archivedAt ? "Job restored" : "Job archived",
          )
        }
      >
        {job.archivedAt ? (
          <ArchiveRestore className="size-4" aria-hidden="true" />
        ) : (
          <Archive className="size-4" aria-hidden="true" />
        )}
      </button>
      <ConfirmDialog
        title="Delete this job?"
        description="The job and its parsed data are removed. This cannot be undone."
        confirmLabel="Delete job"
        onConfirm={() =>
          act(
            "delete",
            async () => {
              await apiSend(`/api/jobs/${job.id}`, "DELETE");
              if (pathname !== "/jobs") router.push("/jobs");
            },
            "Job deleted",
          )
        }
        trigger={
          <button
            type="button"
            className={`${iconClass} hover:text-[var(--bad-ink)]`}
            aria-label={`Delete ${job.title || job.id}`}
            disabled={busy !== null}
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        }
      />
    </div>
  );
}
