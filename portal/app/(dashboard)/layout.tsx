import { ModeOnboard } from "@/components/mode-onboard";
import { Shell } from "@/components/shell";
import { readSettings } from "@/lib/server/settings";

export const dynamic = "force-dynamic";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const settings = readSettings();
  return (
    <Shell>
      {children}
      <ModeOnboard open={!settings.onboardedAt} defaultMode={settings.defaultMode} />
    </Shell>
  );
}
