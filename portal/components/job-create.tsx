"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { apiSend } from "@/lib/client/api";

export function JobCreate({ company }: { company?: string }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = Object.fromEntries(
        [...form.entries()].filter(([, value]) => String(value).trim() !== ""),
      );
      payload.easyApply = form.get("easyApply") === "on";
      const { job } = await apiSend<{ job: { id: string } }>("/api/jobs", "POST", payload);
      toast.success("Job added");
      setOpen(false);
      router.push(`/jobs/${job.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not add the job.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">Add job</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add a job</DialogTitle>
          <DialogDescription>
            Paste the listing URL. The source and ATS are detected from the host. Fill what you know; the rest stays empty.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Listing URL</span>
            <Input name="url" type="url" required placeholder="https://www.linkedin.com/jobs/view/…" />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-label text-muted-foreground">Title</span>
              <Input name="title" placeholder="Frontend engineer" />
            </label>
            <label className="block space-y-1.5">
              <span className="text-label text-muted-foreground">Company</span>
              <Input name="company" defaultValue={company} placeholder="Company name" />
            </label>
            <label className="block space-y-1.5">
              <span className="text-label text-muted-foreground">Location</span>
              <Input name="location" placeholder="City or Remote" />
            </label>
            <label className="block space-y-1.5">
              <span className="text-label text-muted-foreground">Workplace</span>
              <SelectField name="workplace" defaultValue="" className="w-full">
                <option value="">Unknown</option>
                <option value="remote">Remote</option>
                <option value="hybrid">Hybrid</option>
                <option value="onsite">Onsite</option>
              </SelectField>
            </label>
            <label className="block space-y-1.5">
              <span className="text-label text-muted-foreground">Employment type</span>
              <Input name="employmentType" placeholder="Full-time, contract, internship" />
            </label>
            <label className="block space-y-1.5">
              <span className="text-label text-muted-foreground">Posted</span>
              <Input name="postedAt" type="date" />
            </label>
          </div>
          <label className="flex items-center gap-2 text-label">
            <input type="checkbox" name="easyApply" />
            LinkedIn Easy Apply is available
          </label>
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Description</span>
            <Textarea name="description" rows={5} placeholder="Paste the listing text so the engine can score fit" />
          </label>
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Notes</span>
            <Textarea name="notes" rows={2} placeholder="Why this job is worth a look" />
          </label>
          {error && <p className="text-label text-[var(--bad-ink)]">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Adding…" : "Add job"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
