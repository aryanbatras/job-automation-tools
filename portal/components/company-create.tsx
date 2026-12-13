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
import { Input, Textarea } from "@/components/ui/input";
import { apiSend } from "@/lib/client/api";

export function CompanyCreate() {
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
      const payload = Object.fromEntries(
        [...form.entries()].filter(([, value]) => String(value).trim() !== ""),
      );
      await apiSend("/api/companies", "POST", payload);
      toast.success("Company added");
      setOpen(false);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message.replaceAll("_", " ") : "Could not add the company.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">Add company</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a company</DialogTitle>
          <DialogDescription>
            The ATS is detected from the careers URL. Greenhouse, Lever, and Workday stay manual in this release.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Name</span>
            <Input name="name" required />
          </label>
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Careers URL</span>
            <Input name="careersUrl" type="url" placeholder="https://jobs.ashbyhq.com/acme" />
          </label>
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Domain</span>
            <Input name="domain" placeholder="acme.com" />
          </label>
          <label className="block space-y-1.5">
            <span className="text-label text-muted-foreground">Notes</span>
            <Textarea name="notes" rows={2} />
          </label>
          {error && <p className="text-label text-[var(--bad-ink)]">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Adding…" : "Add company"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
