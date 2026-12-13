import { readSettings } from "@/lib/server/settings";
import { SettingsForm } from "@/components/settings-form";

export const dynamic = "force-dynamic";

export default async function SettingsEnginePage() {
  const settings = readSettings();
  return (
    <section aria-labelledby="settings-engine" className="space-y-3">
      <h2 id="settings-engine" className="text-title font-semibold">
        Engine
      </h2>
      <SettingsForm initial={settings} />
    </section>
  );
}
