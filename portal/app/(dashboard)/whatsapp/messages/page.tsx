import Link from "next/link";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { listWhatsAppChannels, messageIsRemote, readWhatsApp, type WaMessage } from "@/lib/server/whatsapp";
import { listJobs } from "@/lib/server/jobs";
import { PromoteMessage } from "@/components/whatsapp-actions";
import { EmptyState } from "@/components/empty-state";
import { formatRelative } from "@/lib/utils";

export const dynamic = "force-dynamic";

const param = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function WhatsAppMessagesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const channelFilter = param(params.channel);
  const store = readWhatsApp();
  const knownChannels = listWhatsAppChannels(store);
  const jobs = listJobs({ source: "whatsapp", archived: "all", limit: 200 }).items;
  const jobById = new Map(jobs.map((job) => [job.id, job]));

  const groups = new Map<string, WaMessage[]>();
  for (const message of store.messages) {
    const channel = message.channel || store.channel || "unknown channel";
    if (channelFilter && channel !== channelFilter) continue;
    groups.set(channel, [...(groups.get(channel) ?? []), message]);
  }

  const channelCounts = new Map<string, number>();
  for (const message of store.messages) {
    const channel = message.channel || store.channel || "unknown channel";
    channelCounts.set(channel, (channelCounts.get(channel) ?? 0) + 1);
  }

  return (
    <div className="min-w-0 space-y-6">
      <Link href="/whatsapp" className="inline-flex items-center gap-1.5 text-caption text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        Back to WhatsApp
      </Link>

      <section aria-labelledby="wa-messages" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="wa-messages" className="text-heading font-semibold">
            Messages
          </h2>
          <span className="text-caption text-muted-foreground">{store.messages.length} kept</span>
        </div>

        {channelCounts.size > 0 && (
          <nav aria-label="Filter by channel" className="flex flex-wrap gap-1.5">
            <Link
              href="/whatsapp/messages"
              aria-current={!channelFilter ? "page" : undefined}
              className="rounded-full bg-card px-3 py-1 text-caption hover:bg-secondary aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground"
            >
              All · {store.messages.length}
            </Link>
            {(knownChannels.length > 0 ? knownChannels : [...channelCounts.keys()]).map((channel) => (
              <Link
                key={channel}
                href={`/whatsapp/messages?channel=${encodeURIComponent(channel)}`}
                aria-current={channelFilter === channel ? "page" : undefined}
                className="rounded-full bg-card px-3 py-1 text-caption hover:bg-secondary aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground"
              >
                {channel} · {channelCounts.get(channel) ?? 0}
              </Link>
            ))}
          </nav>
        )}

        {store.messages.length === 0 ? (
          <EmptyState
            title="No messages stored"
            body="Open WhatsApp Web, sign in, and start a read. Only job-related messages with a hiring signal or a link are kept."
          />
        ) : groups.size === 0 ? (
          <EmptyState title="No messages in this channel" body="Choose All to see every kept message." />
        ) : (
          [...groups.entries()].map(([channel, messages]) => (
            <div key={channel} className="space-y-2">
              <h3 className="break-words text-label font-semibold text-muted-foreground">
                {channel} · {messages.length} messages
              </h3>
              <ul className="space-y-2">
                {messages.map((message) => {
                  const job = message.promotedJobId ? jobById.get(message.promotedJobId) : null;
                  const remote = messageIsRemote(message.text);
                  return (
                    <li key={message.id} className="min-w-0 overflow-hidden rounded-2xl bg-card px-5 py-4">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="text-label font-medium">{message.sender || "Unknown sender"}</span>
                        <Link href={`/whatsapp/messages?channel=${encodeURIComponent(channel)}`} className="text-caption text-primary">
                          {channel}
                        </Link>
                        <span className="text-caption text-muted-foreground">{formatRelative(message.at)}</span>
                        <span className="flex flex-wrap gap-1.5">
                          {remote && <span className="rounded-full bg-secondary px-2 py-0.5 text-caption">remote</span>}
                          {message.links.length > 0 && (
                            <span className="rounded-full bg-secondary px-2 py-0.5 text-caption">
                              {message.links.length} link{message.links.length === 1 ? "" : "s"}
                            </span>
                          )}
                        </span>
                        {message.runId && (
                          <Link href={`/automation/runs/${message.runId}`} className="ml-auto text-caption text-primary">
                            run
                          </Link>
                        )}
                      </div>
                      <p className="mt-2 max-w-prose whitespace-pre-wrap break-words text-body">{message.text}</p>
                      {message.links.length > 0 && (
                        <ul className="mt-2 space-y-1">
                          {message.links.map((link) => (
                            <li key={link.url}>
                              <span className="break-all text-label text-primary">{link.label || link.url}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {job ? (
                        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-secondary px-3 py-2">
                          <div className="min-w-0 flex-1">
                            <Link href={`/jobs/${job.id}`} className="block truncate text-label font-medium hover:underline">
                              {job.title || job.id}
                            </Link>
                            <p className="truncate text-caption text-muted-foreground">
                              {[job.company, job.location, job.status].filter(Boolean).join(" · ")}
                            </p>
                          </div>
                          <Link href={`/jobs/${job.id}`} className="text-caption text-primary">
                            Open job
                          </Link>
                        </div>
                      ) : message.links.length > 0 ? (
                        <div className="mt-3">
                          <PromoteMessage id={message.id} />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </section>

      <p className="flex items-center gap-1.5 text-caption text-muted-foreground">
        <MessageCircle className="size-3.5" aria-hidden="true" />
        Saved channels: {knownChannels.length} · captured: {store.capturedAt ? formatRelative(store.capturedAt) : "never"}
      </p>
    </div>
  );
}
