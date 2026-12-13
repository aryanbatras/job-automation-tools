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
import { apiSend } from "@/lib/client/api";

export function JobEdit({
  job,
  trigger,
}: {
  job: { id: string; title: string; company: string; location: string; description: string; notes: string };
  trigger?: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [form, setForm] = React.useState({
    title: job.title,
    company: job.company,
    location: job.location,
    description: job.description,
    notes: job.notes,
  });

  React.useEffect(() => {
    if (!open) return;
    let live = true;
    fetch(`/api/jobs/${job.id}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!live || !data?.job) return;
        setForm({
          title: data.job.title ?? "",
          company: data.job.company ?? "",
          location: data.job.location ?? "",
          description: data.job.description ?? "",
          notes: data.job.notes ?? "",
        });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [open, job.id]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      await apiSend(`/api/jobs/${job.id}`, "PATCH", form);
      toast.success("Job saved");
      setOpen(false);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Could not save the job.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="outline">
            Edit job
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit job</DialogTitle>
          <DialogDescription>
            Correct what the scrape got wrong. Email drafts use these fields as template values.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-label text-muted-foreground">Title</span>
              <Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-label text-muted-foreground">Company</span>
              <Input value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} />
            </label>
            <label className="block space-y-1.5 sm:col-span-2">
              <span className="text-label text-muted-foreground">Location</span>
              <Input value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} />
            </label>
          </div>
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Description</span>
            <Textarea
              rows={6}
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Notes</span>
            <Textarea rows={3} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
          </label>
          <div className="flex justify-end">
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save job"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
