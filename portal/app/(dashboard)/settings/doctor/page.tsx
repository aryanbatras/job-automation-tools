import { profileCompleteness, readProfile } from "@/lib/server/profile";
import { doctor } from "@/lib/server/system";
import { DoctorRefresh } from "@/components/doctor-refresh";
import { StoreError } from "@/lib/server/store";

export const dynamic = "force-dynamic";

const TONE: Record<string, string> = {
  ok: "text-[var(--good-ink)]",
  warn: "text-[var(--warn-ink)]",
  fail: "text-[var(--bad-ink)]",
};

export default async function SettingsDoctorPage() {
  const system = await doctor();
  let sections: Record<string, string> = {};
  try {
    sections = profileCompleteness(readProfile()).sections;
  } catch (error) {
    if (!(error instanceof StoreError) || error.status !== 404) throw error;
  }

  return (
    <section aria-labelledby="settings-doctor" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="settings-doctor" className="text-title font-semibold">
          Doctor
        </h2>
        <DoctorRefresh />
      </div>

      <ul className="space-y-1">
        {system.checks.map((check) => (
          <li key={check.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-2xl bg-card px-4 py-3">
            <span className="min-w-0 flex-1 text-label font-medium">{check.label}</span>
            <span className={`text-caption ${TONE[check.status] ?? "text-muted-foreground"}`}>{check.status}</span>
            <span className="w-full break-words text-caption text-muted-foreground sm:w-auto sm:max-w-[55%] sm:text-right">
              {check.detail}
            </span>
          </li>
        ))}
      </ul>

      <section className="rounded-2xl bg-card px-5 py-4">
        <h3 className="text-label font-semibold text-muted-foreground">Profile sections</h3>
        <p className="mt-1 text-label">
          Status: <span className="capitalize">{system.preflight.status}</span>
        </p>
        {system.preflight.missing && system.preflight.missing.length > 0 && (
          <p className="mt-2 text-caption text-muted-foreground">Missing: {system.preflight.missing.join(", ")}</p>
        )}
        {Object.keys(sections).length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {Object.entries(sections).map(([name]) => (
              <span key={name} className="rounded-full bg-secondary px-2 py-0.5 text-micro capitalize text-muted-foreground">
                {name.replaceAll("_", " ")}
              </span>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
