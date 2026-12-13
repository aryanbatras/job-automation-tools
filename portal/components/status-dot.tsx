import { cn } from "@/lib/utils";

// One quiet style for every status. The word carries the meaning, not a color.
const TONES: Record<string, string> = {
  good: "bg-secondary text-muted-foreground",
  warn: "bg-secondary text-muted-foreground",
  bad: "bg-secondary text-muted-foreground",
  neutral: "bg-secondary text-muted-foreground",
  signal: "bg-secondary text-muted-foreground",
};

export function StatusDot({
  tone = "neutral",
  children,
  className,
}: {
  tone?: keyof typeof TONES | string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center rounded-full px-2 py-0.5 text-micro font-medium capitalize",
        TONES[tone] ?? TONES.neutral,
        className,
      )}
    >
      {children}
    </span>
  );
}

export function toneForStatus(status: string): string {
  if (["ready", "ok", "completed", "submitted", "applied", "accepted", "verified", "answered"].includes(status)) return "good";
  if (["paused", "awaiting_approval", "blocked", "incomplete", "warn", "unverified", "submission_unverified"].includes(status)) return "warn";
  if (["failed", "error", "interrupted", "invalid", "missing", "rejected", "stop"].includes(status)) return "bad";
  return "neutral";
}
