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

export function CompanyActions({ id, enabled }: { id: string; enabled: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [open, setOpen] = React.useState(false);

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await apiSend(`/api/companies/${id}`, "PATCH", { enabled: !enabled });
            toast.success(enabled ? "Company disabled" : "Company enabled");
            router.refresh();
          } catch (error) {
            toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Update failed");
          } finally {
            setBusy(false);
          }
        }}
      >
        {enabled ? "Disable" : "Enable"}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        Delete
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this company?</DialogTitle>
            <DialogDescription>Linked jobs stay in the job store. The registry entry is removed.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await apiSend(`/api/companies/${id}`, "DELETE");
                  toast.success("Company deleted");
                  router.push("/companies");
                } catch (error) {
                  toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Delete failed");
                } finally {
                  setBusy(false);
                }
              }}
            >
              Delete company
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
