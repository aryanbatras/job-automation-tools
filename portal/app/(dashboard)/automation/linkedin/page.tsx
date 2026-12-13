import Link from "next/link";
import path from "node:path";
import { ArrowRight, Mail, Search } from "lucide-react";
import { listRuns } from "@/lib/server/runs";
import { readSettings } from "@/lib/server/settings";
import { runPreflight } from "@/lib/server/preflight";
import { localDir, readJson } from "@/lib/server/store";
import { channelOf } from "@/lib/runs-view";
import { BackButton } from "@/components/back-button";
import { LinkedInSettings, type LinkedInSearch } from "@/components/linkedin-settings";
import { RunStart } from "@/components/run-start";
import { RunList } from "@/components/run-list";

export const dynamic = "force-dynamic";

export default async function LinkedInPage() {
  const settings = readSettings();
  const preflight = await runPreflight();
  const preferences = readJson<{ search?: LinkedInSearch }>(path.join(localDir, "preferences.json"), {});
  const search = preferences.search ?? {};
  const keywords = Array.isArray(search.keywords) ? search.keywords : [];
  const negatives = Array.isArray(search.excludeWords) ? search.excludeWords : [];
  const runs = listRuns({ limit: 200 }).filter((run) => channelOf(run.mode) === "linkedin");
  const usedKeywords = [
    ...new Set([...keywords, ...runs.flatMap((run) => (run.mode === "posts" || run.mode === "scrape" ? run.config.keywords : []))]),
  ].slice(0, 12);

  return (
    <div className="space-y-8">
      <BackButton fallback="/automation" />

      <div className="flex flex-wrap items-center justify-end gap-2">
        <LinkedInSettings search={search} />
        <RunStart
          keywords={keywords}
          negatives={negatives}
          defaults={{ maxPerRun: settings.limits.maxPerRun, maxPerDay: settings.limits.maxPerDay }}
          preflightReady={preflight.status === "ready"}
        />
      </div>

      <section aria-labelledby="linkedin-runs" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="linkedin-runs" className="text-heading font-semibold">
            Runs
          </h2>
          <Link href="/automation/runs" className="text-caption text-primary">
            All runs
          </Link>
        </div>
        <RunList runs={runs} empty="No LinkedIn runs yet. Start one above." />
      </section>

      <section aria-labelledby="linkedin-more" className="space-y-3">
        <h2 id="linkedin-more" className="text-heading font-semibold">
          Browse
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Link
            href="/jobs?source=linkedin"
            className="group flex items-center gap-3 rounded-2xl bg-card px-5 py-4 hover:bg-secondary"
          >
            <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-body font-semibold">LinkedIn jobs</p>
              <p className="text-caption text-muted-foreground">Every job found, with its status and contact email.</p>
            </div>
            <ArrowRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
          <Link
            href="/automation/runs/emails"
            className="group flex items-center gap-3 rounded-2xl bg-card px-5 py-4 hover:bg-secondary"
          >
            <Mail className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-body font-semibold">Emails</p>
              <p className="text-caption text-muted-foreground">Addresses found in posts, ready to copy.</p>
            </div>
            <ArrowRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
        </div>

        {usedKeywords.length > 0 && (
          <div className="space-y-2 rounded-2xl bg-card px-5 py-4">
            <p className="text-label font-medium">Find jobs by keyword</p>
            <div className="flex flex-wrap gap-1.5">
              {usedKeywords.map((keyword) => (
                <Link
                  key={keyword}
                  href={`/jobs?source=linkedin&q=${encodeURIComponent(keyword)}`}
                  className="rounded-full bg-secondary px-3 py-1 text-caption hover:bg-accent"
                >
                  {keyword}
                </Link>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
