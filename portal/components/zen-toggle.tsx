"use client";

import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

const KEY = "job-automate:zen";

function readZen() {
  return window.localStorage.getItem(KEY) === "on";
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener("job-automate:zen-change", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("job-automate:zen-change", onChange);
  };
}

/**
 * Zen mode hides the interface around the page: the sidebar, the top title,
 * the dock and the mode switch. The page content stays. One button brings
 * everything back.
 */
/** The one control that stays on screen while zen mode hides the frame. */
export function ZenRestore() {
  const zen = React.useSyncExternalStore(subscribe, readZen, () => false);
  if (!zen) return null;
  return (
    <button
      type="button"
      onClick={() => {
        window.localStorage.setItem(KEY, "off");
        document.documentElement.dataset.zen = "off";
        window.dispatchEvent(new Event("job-automate:zen-change"));
      }}
      className="fixed right-3 top-3 z-50 inline-flex h-9 items-center gap-2 rounded-xl bg-card px-3 text-label text-muted-foreground hover:text-foreground"
    >
      <Eye className="size-4" aria-hidden="true" />
      Show all
    </button>
  );
}

export function ZenToggle({ className }: { className?: string }) {
  const zen = React.useSyncExternalStore(subscribe, readZen, () => false);

  React.useEffect(() => {
    document.documentElement.dataset.zen = readZen() ? "on" : "off";
  }, []);

  function toggle() {
    const next = !readZen();
    window.localStorage.setItem(KEY, next ? "on" : "off");
    document.documentElement.dataset.zen = next ? "on" : "off";
    window.dispatchEvent(new Event("job-automate:zen-change"));
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={zen}
      aria-label={zen ? "Show the interface" : "Zen mode: hide the interface"}
      title={zen ? "Show the interface" : "Zen mode: hide the interface"}
      className={cn(
        "inline-flex h-9 items-center gap-2 rounded-xl bg-secondary px-2.5 text-label text-muted-foreground hover:text-foreground",
        className,
      )}
    >
      {zen ? <Eye className="size-4" aria-hidden="true" /> : <EyeOff className="size-4" aria-hidden="true" />}
      <span className="shell-label">{zen ? "Show all" : "Zen mode"}</span>
    </button>
  );
}
