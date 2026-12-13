"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

/** Copy the run's contact emails as one comma-separated list. */
export function CopyEmails({ emails }: { emails: string[] }) {
  const [done, setDone] = React.useState(false);

  async function copy() {
    const value = emails.join(", ");
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      setTimeout(() => setDone(false), 1600);
      toast.success(`${emails.length} ${emails.length === 1 ? "email" : "emails"} copied`);
    } catch {
      toast.error("Could not copy. Select the list and copy it by hand.");
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      disabled={emails.length === 0}
      className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-caption font-medium hover:opacity-90 disabled:opacity-50"
    >
      {done ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
      Copy all emails
    </button>
  );
}
