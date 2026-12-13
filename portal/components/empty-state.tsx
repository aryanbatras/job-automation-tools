import Link from "next/link";

export function EmptyState({
  title,
  body,
  href,
  action,
}: {
  title: string;
  body: string;
  href?: string;
  action?: string;
}) {
  return (
    <div className="rounded-2xl bg-card px-6 py-10">
      <p className="text-title font-semibold">{title}</p>
      <p className="mt-2 max-w-prose text-body text-muted-foreground">{body}</p>
      {href && action && (
        <Link
          href={href}
          className="mt-4 inline-flex h-9 items-center rounded-full bg-primary px-4 text-label font-medium text-primary-foreground"
        >
          {action}
        </Link>
      )}
    </div>
  );
}

export function FitBadge({ score, verdict }: { score: number | null; verdict: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2 py-0.5 text-micro font-medium text-muted-foreground">
      {score === null ? (
        <span className="capitalize">{verdict}</span>
      ) : (
        <>
          {`Fit ${score}`}
          <span className="capitalize opacity-70">{verdict}</span>
        </>
      )}
    </span>
  );
}
