import path from "node:path";
import { localDir, readJson } from "@/lib/server/store";
import { listWhatsAppChannels, readWhatsApp, readWhatsAppDefaults } from "@/lib/server/whatsapp";
import { AutomationSettings } from "@/components/automation-settings";

export const dynamic = "force-dynamic";

export default function SettingsAutomationPage() {
  const preferences = readJson<{ search?: Record<string, unknown> }>(path.join(localDir, "preferences.json"), {});
  const whatsapp = readWhatsAppDefaults();
  const channels = listWhatsAppChannels(readWhatsApp());
  return (
    <AutomationSettings
      whatsapp={{
        channels: whatsapp.channels,
        filters: whatsapp.filters,
        remoteOnly: whatsapp.remoteOnly,
        linksOnly: whatsapp.linksOnly,
        sinceDays: whatsapp.sinceDays,
      }}
      search={preferences.search ?? {}}
      channels={channels}
    />
  );
}
