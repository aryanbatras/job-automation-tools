import { listRuns } from "@/lib/server/runs";
import { doctor } from "@/lib/server/system";
import { dataFileCount } from "@/lib/server/backup";
import { SystemSettings } from "@/components/system-settings";
import { DataBackup } from "@/components/data-backup";

export const dynamic = "force-dynamic";

export default async function SettingsSystemPage() {
  const runs = listRuns({ limit: 5 });
  const system = await doctor();
  const recentEvents = runs
    .flatMap((run) =>
      run.events.slice(-2).map((event) => ({ id: run.id, mode: run.mode, status: run.status, message: event.message, at: event.at })),
    )
    .sort((left, right) => (left.at < right.at ? 1 : -1))
    .slice(0, 8);

  return (
    <section aria-labelledby="settings-system" className="space-y-3">
      <h2 id="settings-system" className="text-title font-semibold">
        System
      </h2>
      <DataBackup files={dataFileCount()} />
      <SystemSettings
        status={{
          checks: system.checks,
          paths: system.paths,
          versions: system.versions,
          recent: recentEvents,
        }}
      />
    </section>
  );
}
