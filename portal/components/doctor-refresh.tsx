"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiSend } from "@/lib/client/api";

export function DoctorRefresh() {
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
          await apiSend("/api/system/doctor", "POST");
          toast.success("Doctor checks refreshed");
          router.refresh();
        } catch (error) {
          toast.error(error instanceof Error ? error.message.replaceAll("_", " ") : "Doctor failed");
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? "Checking…" : "Run doctor"}
    </Button>
  );
}
