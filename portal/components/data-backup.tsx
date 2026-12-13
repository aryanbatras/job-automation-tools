"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { apiSend } from "@/lib/client/api";

interface Snapshot {
  version: number;
  createdAt: string;
  files: Record<string, string>;
}

export function DataBackup({ files }: { files: number }) {
  const router = useRouter();
  const [snapshot, setSnapshot] = React.useState<Snapshot | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<string | null>(null);
  const input = React.useRef<HTMLInputElement>(null);

  async function pick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(null);
    setDone(null);
    try {
      const parsed = JSON.parse(await file.text()) as Snapshot;
      if (parsed.version !== 1 || !parsed.files || typeof parsed.files !== "object") {
        throw new Error("This file is not a portal backup.");
      }
      setSnapshot(parsed);
    } catch (caught) {
      setSnapshot(null);
      setError(caught instanceof Error ? caught.message.replaceAll("_", " ") : "Could not read the file.");
    }
  }

  async function restore() {
    if (!snapshot) return;
    try {
      const result = await apiSend<{ restored: number; skipped: number }>("/api/backup", "POST", snapshot);
      setDone(`Restored ${result.restored} files${result.skipped > 0 ? `, skipped ${result.skipped}` : ""}.`);
      toast.success("Backup restored");
      setSnapshot(null);
      router.refresh();
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message.replaceAll("_", " ") : "Could not restore the backup");
    }
  }

  const fileCount = snapshot ? Object.keys(snapshot.files).length : 0;

  return (
    <section className="rounded-2xl bg-card px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-title font-semibold">Backup and restore</h2>
        <span className="text-caption text-muted-foreground">{files} files in portal/data</span>
      </div>
      <p className="mt-1 max-w-prose text-label text-muted-foreground">
        portal/data is not in git. Download a copy after a good day of work. A restore keeps a safety copy of the
        current data first.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <a
          href="/api/backup"
          download
          className="inline-flex h-9 items-center gap-2 rounded-full bg-secondary px-4 text-label font-medium hover:bg-accent"
        >
          <Download className="size-4" aria-hidden="true" />
          Download backup
        </a>
        <input ref={input} type="file" accept="application/json,.json" className="hidden" onChange={pick} />
        <Button size="sm" variant="outline" onClick={() => input.current?.click()}>
          <Upload className="size-4" aria-hidden="true" />
          Choose a backup file
        </Button>
        {snapshot && (
          <ConfirmDialog
            title="Restore this backup?"
            description={`${fileCount} files are written over the current ones. The current data is saved to portal/data/backups first.`}
            confirmLabel="Restore backup"
            onConfirm={restore}
            trigger={<Button size="sm">Restore {fileCount} files</Button>}
          />
        )}
      </div>
      {snapshot && (
        <p className="mt-2 text-caption text-muted-foreground">
          Backup made {new Date(snapshot.createdAt).toLocaleString()} · {fileCount} files
        </p>
      )}
      {error && <p className="mt-2 text-label text-[var(--bad-ink)]">{error}</p>}
      {done && <p className="mt-2 text-label text-[var(--good-ink)]">{done}</p>}
    </section>
  );
}
