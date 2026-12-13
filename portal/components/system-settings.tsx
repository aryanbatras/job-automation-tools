import { StatusDot } from "@/components/status-dot";
import type { DoctorCheck } from "@/lib/server/system";

export interface SystemStatus {
  checks: DoctorCheck[];
  paths: Record<string, string>;
  versions: Record<string, string>;
  recent: { id: string; mode: string; status: string; message: string; at: string }[];
}

export function SystemSettings({ status }: { status: SystemStatus }) {
  return (
    <div className="space-y-3">
      <section className="rounded-2xl bg-card px-5 py-4">
        <h2 className="text-title font-semibold">System doctor</h2>
        <ul className="mt-3 space-y-2">
          {status.checks.map((check) => (
            <li key={check.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label">
              <StatusDot
                tone={
                  check.status === "ok" ? "good" : check.status === "fail" ? "bad" : check.status === "warn" ? "warn" : "neutral"
                }
              >
                {check.label}
              </StatusDot>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{check.detail}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl bg-card px-5 py-4">
        <h2 className="text-title font-semibold">Paths and versions</h2>
        <dl className="mt-2 grid gap-x-6 gap-y-1 text-label sm:grid-cols-2">
          {Object.entries(status.versions).map(([name, value]) => (
            <div key={name} className="flex gap-2">
              <dt className="w-16 shrink-0 text-muted-foreground">{name}</dt>
              <dd className="font-mono text-caption">{value}</dd>
            </div>
          ))}
          {Object.entries(status.paths).map(([name, value]) => (
            <div key={name} className="flex min-w-0 gap-2">
              <dt className="w-16 shrink-0 text-muted-foreground">{name}</dt>
              <dd className="truncate font-mono text-caption">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rounded-2xl bg-card px-5 py-4">
        <h2 className="text-title font-semibold">Recent run log</h2>
        {status.recent.length === 0 ? (
          <p className="mt-2 text-label text-muted-foreground">No run events yet.</p>
        ) : (
          <ul className="mt-2 space-y-1 font-mono text-caption">
            {status.recent.map((event, index) => (
              <li key={`${event.id}-${index}`} className="flex gap-2">
                <span className="shrink-0 text-muted-foreground">{event.at.slice(11, 19)}</span>
                <span className="shrink-0 text-muted-foreground">{event.id}</span>
                <span className="min-w-0 flex-1 truncate">{event.message}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
