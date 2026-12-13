import Link from "next/link";
import path from "node:path";
import { answerGaps, listAnswers } from "@/lib/server/answers";
import { readProfile } from "@/lib/server/profile";
import { readResumeDraft } from "@/lib/server/resume";
import { readSuggestions } from "@/lib/server/suggestions";
import { localDir, readJson, StoreError } from "@/lib/server/store";
import { ProfileEditor } from "@/components/profile-editor";
import { ProfileRaw } from "@/components/profile-raw";
import { AnswerBank } from "@/components/answer-bank";
import { GapsBulk } from "@/components/gaps-bulk";
import { ProfileGuard, ProfileTabs, type ProfileTab } from "@/components/profile-dirty";
import { ResumeUpload, ResumeView, SuggestionActions } from "@/components/resume-suggestions";

export const dynamic = "force-dynamic";

type Tab = "overview" | "facts" | "answers" | "resume" | "gaps" | "config";

const TABS: { id: Tab; title: string }[] = [
  { id: "overview", title: "Overview" },
  { id: "facts", title: "Profile facts" },
  { id: "answers", title: "Answer bank" },
  { id: "resume", title: "Resume" },
  { id: "gaps", title: "Unanswered" },
  { id: "config", title: "Config & JSON" },
];

const param = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const requested = param(params.tab) as Tab;
  const tab: Tab = TABS.some((item) => item.id === requested) ? requested : "overview";
  const defaultLabel = param(params.label);

  let profile = null;
  try {
    profile = readProfile();
  } catch (error) {
    if (!(error instanceof StoreError) || error.status !== 404) throw error;
  }
  const answers = listAnswers();
  const gaps = answerGaps();
  const suggestions = readSuggestions().items.filter((item) => item.status === "pending");
  const draft = readResumeDraft();
  const pendingAnswers = readJson<{ entries?: Record<string, unknown>[] }>(
    path.join(localDir, "pending-answers.json"),
    { entries: [] },
  );
  const everything = {
    exportedAt: new Date().toISOString(),
    profile,
    answered: answers,
    unanswered: gaps.pending,
    pendingAnswers: Array.isArray(pendingAnswers.entries) ? pendingAnswers.entries : [],
  };

  const tabs: ProfileTab[] = TABS.map((item) => {
    const meta =
      item.id === "facts"
        ? profile
          ? "edit profile facts"
          : "no profile yet"
        : item.id === "answers"
          ? `${answers.length} confirmed`
          : item.id === "resume"
            ? draft
              ? `${draft.characterCount.toLocaleString()} characters`
              : "no resume"
            : item.id === "gaps"
              ? `${gaps.pending.length} waiting`
              : item.id === "config"
                ? "raw store and schema"
                : "status and shortcuts";
    return {
      ...item,
      meta,
      href: item.id === "overview" ? "/profile" : `/profile?tab=${item.id}`,
      active: tab === item.id,
    };
  });

  return (
    <ProfileGuard>
      <div className="min-w-0 space-y-6">
        <ProfileTabs items={tabs} />

        {tab === "overview" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card px-5 py-4">
            <p className="text-label text-muted-foreground">Profile checks moved to Settings.</p>
            <Link href="/settings?section=doctor" className="text-label font-medium text-primary">
              Open Doctor
            </Link>
          </div>
        )}

        {tab === "facts" &&
          (profile ? (
            <ProfileEditor initial={profile} />
          ) : (
            <p className="rounded-2xl bg-card px-5 py-4 text-label text-muted-foreground">
              No profile store found at linkedin/content/local/profile.json.
            </p>
          ))}

        {tab === "config" &&
          (profile ? (
            <ProfileRaw initial={profile} everything={everything} />
          ) : (
            <p className="rounded-2xl bg-card px-5 py-4 text-label text-muted-foreground">
              No profile store found. Finish onboarding to create it.
            </p>
          ))}

        {tab === "answers" && (
          <section className="min-w-0 rounded-2xl bg-card px-5 py-4">
            <h2 className="text-title font-semibold">Answer bank</h2>
            <div className="mt-3">
              <AnswerBank entries={answers} defaultLabel={defaultLabel} />
            </div>
          </section>
        )}

        {tab === "resume" && (
          <div className="space-y-4">
            <section className="min-w-0 rounded-2xl bg-card px-5 py-4">
              <h2 className="text-title font-semibold">Resume</h2>
              <div className="mt-3">
                <ResumeUpload
                  draft={
                    draft
                      ? {
                          sourceName: draft.sourceName,
                          sourcePath: draft.sourcePath ?? null,
                          characters: draft.characterCount,
                          extractedAt: draft.extractedAt,
                        }
                      : null
                  }
                />
              </div>
            </section>
            {draft && (
              <ResumeView
                draft={{
                  sourceName: draft.sourceName,
                  sourcePath: draft.sourcePath ?? null,
                  format: draft.format,
                  characters: draft.characterCount,
                  extractedAt: draft.extractedAt,
                  text: draft.text,
                }}
              />
            )}
            <section className="min-w-0 rounded-2xl bg-card px-5 py-4">
              <h2 className="text-title font-semibold">Suggestions</h2>
              {suggestions.length === 0 ? (
                <p className="mt-2 text-label text-muted-foreground">No pending suggestions.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {suggestions.map((suggestion) => (
                    <li key={suggestion.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 rounded-xl bg-secondary px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-mono text-caption text-muted-foreground">{suggestion.path}</p>
                        <p className="mt-0.5 break-words text-label font-medium">{suggestion.value}</p>
                        <p className="mt-0.5 text-caption text-muted-foreground">
                          {suggestion.reason || suggestion.source} · {suggestion.confidence} confidence
                        </p>
                      </div>
                      <SuggestionActions id={suggestion.id} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {tab === "gaps" && (
          <section className="min-w-0 rounded-2xl bg-card px-5 py-4">
            <h2 className="text-title font-semibold">Unanswered questions</h2>
            <p className="mt-1 text-caption text-muted-foreground">
              A question that stopped a run. Answer it once and the engine stops asking. Select several to set the same
              status, or open one to give a real answer.
            </p>
            {gaps.pending.length === 0 ? (
              <p className="mt-2 text-label text-muted-foreground">Nothing waiting for an answer.</p>
            ) : (
              <div className="mt-3">
                <GapsBulk items={gaps.pending.map((item) => ({ label: item.label, status: item.status }))} />
              </div>
            )}
          </section>
        )}
      </div>
    </ProfileGuard>
  );
}
