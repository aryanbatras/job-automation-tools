"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

export type UiMode = "ai" | "manual";
const COOKIE = "job-automate:mode";
const MODE_EVENT = "job-automate:mode-change";

function readMode(): UiMode {
  const match = document.cookie.match(/(?:^|;\s*)job-automate:mode=(ai|manual)/);
  return match?.[1] === "manual" ? "manual" : "ai";
}

function subscribe(onChange: () => void) {
  window.addEventListener(MODE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(MODE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** The current interface mode, shared by the shell and the switch. */
export function useUiMode(): UiMode {
  return React.useSyncExternalStore(subscribe, readMode, () => "ai" as const);
}

function writeMode(mode: UiMode) {
  document.cookie = `${COOKIE}=${mode}; path=/; max-age=31536000; samesite=lax`;
  document.documentElement.dataset.mode = mode;
  window.dispatchEvent(new Event(MODE_EVENT));
}

/**
 * One control for the whole interface. AI mode shows model-driven features.
 * Manual mode shows only the deterministic, hand-driven ones.
 */
export function ModeSwitch({ className, labels = true }: { className?: string; labels?: boolean }) {
  const router = useRouter();
  const mode = useUiMode();

  React.useEffect(() => {
    document.documentElement.dataset.mode = readMode();
  }, []);

  function toggle() {
    const next = mode === "ai" ? "manual" : "ai";
    writeMode(next);
    // Each mode has one home. AI mode opens the chat; manual mode opens Automation.
    router.push(next === "ai" ? "/chat" : "/automation");
    router.refresh();
  }

  const label = mode === "ai" ? "AI mode" : "Manual mode";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={`${label}. Change mode`}
      title={`${label}. Change mode`}
      className={cn(
        "inline-flex h-9 items-center gap-2 rounded-xl bg-secondary px-2.5 text-caption font-medium text-foreground hover:bg-accent",
        className,
      )}
      data-mode={mode}
    >
      {labels && <span className="truncate">{label}</span>}
      {labels && <span className="text-micro text-muted-foreground">Change</span>}
      {!labels && <span className="text-caption">{mode === "ai" ? "AI" : "Manual"}</span>}
    </button>
  );
}
