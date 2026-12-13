import Link from "next/link";
import path from "node:path";
import { ArrowRight, Linkedin, MessageCircle, PlayCircle } from "lucide-react";
import { listRuns } from "@/lib/server/runs";
import { readSettings } from "@/lib/server/settings";
import { runPreflight } from "@/lib/server/preflight";
import { localDir, readJson } from "@/lib/server/store";
import { channelOf } from "@/lib/runs-view";
import { RunStart } from "@/components/run-start";
import { RunList } from "@/components/run-list";
import { formatRelative } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AutomationPage() {
  const runs = listRuns({ limit: 200 });
  const settings = readSettings();
  const preflight = await runPreflight();
  const preferences = readJson<{ search?: { keywords?: string[]; excludeWords?: string[] } }>(
    path.join(localDir, "preferences.json"),
    {},
  );
  const keywords = Array.isArray(preferences.search?.keywords) ? preferences.search.keywords : [];
  const negatives = Array.isArray(preferences.search?.excludeWords) ? preferences.search.excludeWords : [];

  const cards = [
    { href: "/automation/linkedin", title: "LinkedIn", icon: Linkedin, channel: "linkedin" as const },
    { href: "/automation/whatsapp", title: "WhatsApp", icon: MessageCircle, channel: "whatsapp" as const },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-end gap-3">
        <RunStart
          keywords={keywords}
          negatives={negatives}
          defaults={{ maxPerRun: settings.limits.maxPerRun, maxPerDay: settings.limits.maxPerDay }}
          preflightReady={preflight.status === "ready"}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {cards.map(({ href, title, icon: Icon, channel }) => {
          const channelRuns = runs.filter((run) => channelOf(run.mode) === channel);
          const last = channelRuns[0];
          return (
            <Link
              key={href}
              href={href}
              className="group flex min-h-40 flex-col justify-between rounded-2xl bg-card px-5 py-5 transition-colors hover:bg-secondary"
            >
              <div className="flex items-start justify-between gap-3">
                <Icon className="size-8 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="text-caption text-muted-foreground">
                  {channelRuns.length} run{channelRuns.length === 1 ? "" : "s"}
                </span>
              </div>
              <div className="mt-6 flex items-end gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-heading font-semibold">{title}</p>
                  <p className="mt-1 text-caption text-muted-foreground">
                    {last ? `Last run ${formatRelative(last.createdAt)}` : "No runs yet"}
                  </p>
                </div>
                <ArrowRight
                  className="size-6 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </div>
            </Link>
          );
        })}
      </div>

      <section aria-labelledby="automation-runs" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="automation-runs" className="text-heading font-semibold">
            Runs
          </h2>
        </div>
        <RunList runs={runs.slice(0, 40)} empty="No runs yet. Start one above, or open LinkedIn or WhatsApp." />
      </section>

      <Link
        href="/automation/runs"
        className="group flex items-center gap-3 rounded-2xl bg-card px-5 py-5 hover:bg-secondary"
      >
        <PlayCircle className="size-6 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-body font-semibold">All runs</p>
          <p className="text-caption text-muted-foreground">Every run from both sources, with its full record.</p>
        </div>
        <ArrowRight
          className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1"
          aria-hidden="true"
        />
      </Link>
    </div>
  );
}
