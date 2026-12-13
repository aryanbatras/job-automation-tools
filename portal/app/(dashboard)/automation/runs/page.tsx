import Link from "next/link";
import path from "node:path";
import { ArrowRight, ChevronLeft, ChevronRight, Mail, Search } from "lucide-react";
import { pageRuns } from "@/lib/server/runs";
import { readSettings } from "@/lib/server/settings";
import { runPreflight } from "@/lib/server/preflight";
import { finderView } from "@/lib/server/job-finder";
import { localDir, readJson } from "@/lib/server/store";
import { BackButton } from "@/components/back-button";
import { RunStart } from "@/components/run-start";
import { RunList } from "@/components/run-list";

export const dynamic = "force-dynamic";

const param = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function RunsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const q = param(params.q);
  const settings = readSettings();
  const preflight = await runPreflight();
  const finder = finderView();
  const result = pageRuns({ q, page: Number(param(params.page)) || 1, perPage: 20 });
  const preferences = readJson<{ search?: { keywords?: string[]; excludeWords?: string[] } }>(
    path.join(localDir, "preferences.json"),
    {},
  );
  const keywords = Array.isArray(preferences.search?.keywords) ? preferences.search.keywords : [];
  const negatives = Array.isArray(preferences.search?.excludeWords) ? preferences.search.excludeWords : [];
  const pageHref = (page: number) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (page > 1) query.set("page", String(page));
    const value = query.toString();
    return value ? `/automation/runs?${value}` : "/automation/runs";
  };

  return (
    <div className="space-y-6">
      <BackButton fallback="/automation" />

      <div className="flex flex-wrap items-center justify-end gap-3">
        <RunStart
          keywords={keywords}
          negatives={negatives}
          defaults={{ maxPerRun: settings.limits.maxPerRun, maxPerDay: settings.limits.maxPerDay }}
          preflightReady={preflight.status === "ready"}
        />
      </div>

      <form method="get" role="search" className="flex flex-wrap items-center gap-2">
        <span className="relative min-w-0 flex-1 sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            name="q"
            defaultValue={q}
            aria-label="Search runs"
            placeholder="Search id, keyword, channel, status or note"
            className="h-9 w-full rounded-xl bg-card pl-9 pr-3 text-label outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </span>
        <button type="submit" className="h-9 rounded-full bg-secondary px-4 text-label font-medium">
          Search
        </button>
        {q && (
          <Link href="/automation/runs" className="px-2 text-label text-muted-foreground hover:text-foreground">
            Clear
          </Link>
        )}
        <span className="ml-auto text-caption text-muted-foreground">
          {result.total} run{result.total === 1 ? "" : "s"}
          {q ? " match" : ""}
        </span>
      </form>

      <RunList
        runs={result.items}
        empty={q ? "No runs match this search." : "No runs yet. Start one to find jobs. Each run keeps its own record."}
      />

      {result.pages > 1 && (
        <nav aria-label="Run pages" className="flex items-center justify-between gap-3">
          {result.page > 1 ? (
            <Link href={pageHref(result.page - 1)} className="inline-flex items-center gap-1.5 text-label text-primary">
              <ChevronLeft className="size-4" aria-hidden="true" />
              Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="text-caption text-muted-foreground">
            Page {result.page} of {result.pages}
          </span>
          {result.page < result.pages ? (
            <Link href={pageHref(result.page + 1)} className="inline-flex items-center gap-1.5 text-label text-primary">
              Older
              <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}

      <section className="rounded-2xl bg-card px-5 py-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-title font-semibold">
              <Mail className="size-4 text-muted-foreground" aria-hidden="true" />
              Emails found
            </p>
            <p className="mt-1 text-caption text-muted-foreground">
              {finder.emails.length} {finder.emails.length === 1 ? "address" : "addresses"} from the last posts read.
            </p>
          </div>
          <Link href="/automation/runs/emails" className="inline-flex items-center gap-1.5 text-label text-primary">
            Open emails
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
}
