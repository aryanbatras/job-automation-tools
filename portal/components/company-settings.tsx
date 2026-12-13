"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Settings } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiSend } from "@/lib/client/api";

export function CompanySettings({
  id,
  name: initialName,
  careersUrl: initialCareers,
  notes: initialNotes = "",
}: {
  id?: string | null;
  name: string;
  careersUrl: string;
  notes?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [name, setName] = React.useState(initialName);
  const [careersUrl, setCareersUrl] = React.useState(initialCareers);
  const [notes, setNotes] = React.useState(initialNotes);

  async function save() {
    setBusy(true);
    try {
      if (id) {
        await apiSend(`/api/companies/${id}`, "PATCH", { name, careersUrl, notes });
        toast.success("Company saved");
        setOpen(false);
        router.refresh();
      } else {
        const { company } = await apiSend<{ company: { id: string } }>("/api/companies", "POST", {
          name,
          careersUrl,
          notes,
        });
        toast.success("Company saved");
        setOpen(false);
        router.push(`/companies/${company.id}`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not save the company");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Company settings"
        className="grid size-9 place-items-center rounded-full bg-secondary text-muted-foreground hover:text-foreground"
      >
        <Settings className="size-4" aria-hidden="true" />
      </button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Company settings</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Name</span>
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Careers page</span>
            <Input
              value={careersUrl}
              onChange={(event) => setCareersUrl(event.target.value)}
              placeholder="https://company.com/careers"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Notes</span>
            <Input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional" />
          </label>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={save} disabled={busy || !name.trim()}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
