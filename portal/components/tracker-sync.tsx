"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiSend } from "@/lib/client/api";

export function TrackerSync() {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);

  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const result = await apiSend<{ created: number; updated: number }>(
            "/api/applications/sync-tracker",
            "POST",
          );
          toast.success(`Tracker synced: ${result.created} created, ${result.updated} updated`);
          router.refresh();
        } catch (error) {
          toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Sync failed");
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? "Syncing…" : "Sync tracker"}
    </Button>
  );
}
