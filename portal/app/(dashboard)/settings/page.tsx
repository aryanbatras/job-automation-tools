import Link from "next/link";
import { ArrowRight, Mail, Plug, Settings2, ShieldCheck, Smartphone, Stethoscope, Workflow, Wrench } from "lucide-react";
import { BackButton } from "@/components/back-button";
import { readSettings } from "@/lib/server/settings";
import { publicEmailConfig } from "@/lib/server/email";
import { playwrightConfigured } from "@/lib/server/system";
import SettingsEnginePage from "./engine/page";
import SettingsAutomationPage from "./automation/page";
import SettingsEmailPage from "./email/page";
import SettingsMcpPage from "./mcp/page";
import SettingsPhonePage from "./phone/page";
import SettingsSystemPage from "./system/page";
import SettingsPoliciesPage from "./policies/page";
import SettingsDoctorPage from "./doctor/page";

export const dynamic = "force-dynamic";

const param = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const section = param(params.section);
  const settings = readSettings();
  const email = publicEmailConfig();
  const mcpReady = playwrightConfigured();

  const sections = [
    { slug: "automation", icon: Workflow, title: "Automation", note: "Saved filters · edit on each source", Content: SettingsAutomationPage },
    { slug: "engine", icon: Settings2, title: "Engine", note: `${settings.limits.maxPerRun}/run · ${settings.limits.maxPerDay}/day`, Content: SettingsEnginePage },
    { slug: "email", icon: Mail, title: "Email", note: email.fromEmail || "Sender not set", Content: SettingsEmailPage },
    { slug: "mcp", icon: Plug, title: "MCP", note: mcpReady ? "Playwright ready" : "Playwright missing", Content: SettingsMcpPage },
    { slug: "phone", icon: Smartphone, title: "Phone access", note: "Pair a phone", Content: SettingsPhonePage },
    { slug: "doctor", icon: Stethoscope, title: "Doctor", note: "Checks and profile status", Content: SettingsDoctorPage },
    { slug: "system", icon: Wrench, title: "System", note: "Versions and paths", Content: SettingsSystemPage },
    { slug: "policies", icon: ShieldCheck, title: "Site policies", note: "Stop rules", Content: SettingsPoliciesPage },
  ];

  const open = sections.find((item) => item.slug === section);

  if (open) {
    const { Content } = open;
    return (
      <div className="space-y-4">
        <BackButton fallback="/settings" />
        <Content />
      </div>
    );
  }

  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {sections.map(({ slug, icon: Icon, title, note }) => (
        <li key={slug}>
          <Link
            href={`/settings?section=${slug}`}
            scroll={false}
            className="flex items-center gap-3 rounded-2xl bg-card px-5 py-4 hover:bg-secondary/60"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-secondary text-muted-foreground">
              <Icon className="size-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-title font-semibold">{title}</span>
              <span className="block text-caption text-muted-foreground">{note}</span>
            </span>
            <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
