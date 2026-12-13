import Link from "next/link";
import { ArrowLeft, ArrowRight, MessageSquareText, PlayCircle } from "lucide-react";
import { listRuns } from "@/lib/server/runs";
import { listWhatsAppChannels, readWhatsApp, readWhatsAppDefaults } from "@/lib/server/whatsapp";
import { channelOf } from "@/lib/runs-view";
import { WhatsAppRead, WhatsAppTalk } from "@/components/whatsapp-actions";
import { RunList } from "@/components/run-list";
import { formatRelative } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function WhatsAppPage() {
  const store = readWhatsApp();
  const defaults = readWhatsAppDefaults();
  const knownChannels = listWhatsAppChannels(store);
  const runs = listRuns({ limit: 200 }).filter((run) => channelOf(run.mode) === "whatsapp");
  const lastRun = runs[0] ?? null;
  const talking = lastRun && ["paused", "awaiting_approval", "interrupted"].includes(lastRun.status) ? lastRun : null;
  const talkEvents = (talking?.events ?? [])
    .filter((event) => ["message", "paused", "error"].includes(event.type))
    .slice(-8)
    .map((event) => ({ at: event.at, type: event.type, message: event.message, level: event.level }));

  return (
    <div className="min-w-0 space-y-8">
      <Link href="/automation" className="inline-flex items-center gap-1.5 text-caption text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        Back to automation
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-heading font-semibold">WhatsApp</h1>
          <p className="mt-1 text-caption text-muted-foreground">
            {lastRun ? `Last read ${formatRelative(lastRun.createdAt)}` : "No reads yet"} · {store.messages.length} messages
          </p>
        </div>
        <WhatsAppRead
          channels={defaults.channels}
          filters={defaults.filters}
          remoteOnly={defaults.remoteOnly}
          linksOnly={defaults.linksOnly}
          sinceDays={defaults.sinceDays}
          availableChannels={knownChannels}
          withStart
        />
      </div>

      {talking && talkEvents.length > 0 && <WhatsAppTalk runId={talking.id} events={talkEvents} />}

      <section aria-labelledby="whatsapp-runs" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="whatsapp-runs" className="text-heading font-semibold">
            Runs
          </h2>
          <Link href="/automation/runs" className="text-caption text-primary">
            All runs
          </Link>
        </div>
        <RunList runs={runs} empty="No channel reads yet. Open Filters and start a read." />
      </section>

      <section aria-labelledby="whatsapp-browse" className="space-y-3">
        <h2 id="whatsapp-browse" className="text-heading font-semibold">
          Browse
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Link
            href="/whatsapp/messages"
            className="group flex items-center gap-3 rounded-2xl bg-card px-5 py-4 hover:bg-secondary"
          >
            <MessageSquareText className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-body font-semibold">Messages</p>
              <p className="text-caption text-muted-foreground">Every kept message, grouped by channel.</p>
            </div>
            <ArrowRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
          <Link
            href="/automation/runs"
            className="group flex items-center gap-3 rounded-2xl bg-card px-5 py-4 hover:bg-secondary"
          >
            <PlayCircle className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-body font-semibold">All runs</p>
              <p className="text-caption text-muted-foreground">LinkedIn and WhatsApp runs together.</p>
            </div>
            <ArrowRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
        </div>

        {knownChannels.length > 0 && (
          <div className="space-y-2 rounded-2xl bg-card px-5 py-4">
            <p className="text-label font-medium">Messages by channel</p>
            <div className="flex flex-wrap gap-1.5">
              {knownChannels.map((channel) => (
                <Link
                  key={channel}
                  href={`/whatsapp/messages?channel=${encodeURIComponent(channel)}`}
                  className="rounded-full bg-secondary px-3 py-1 text-caption hover:bg-accent"
                >
                  {channel}
                </Link>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
