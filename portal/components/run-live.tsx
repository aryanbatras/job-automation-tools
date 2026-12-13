"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

export function RunLive({ id }: { id: string }) {
  const router = useRouter();

  React.useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const stream = new EventSource(`/api/runs/${encodeURIComponent(id)}/events`);
    const refresh = () => router.refresh();
    stream.addEventListener("run", refresh);
    stream.addEventListener("done", () => stream.close());
    return () => {
      stream.removeEventListener("run", refresh);
      stream.close();
    };
  }, [id, router]);

  return null;
}
