import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("flex min-w-0 flex-col leading-none", className)}>
      <span className="truncate text-title font-semibold tracking-tight">Job Automate</span>
      <span className="mt-1 text-micro uppercase tracking-[0.14em] text-muted-foreground">
        control plane
      </span>
    </span>
  );
}
