import path from "node:path";
import { body, handle, json } from "@/lib/server/route";
import { isoNow, localDir, readJson, StoreError, text, writeJsonAtomic } from "@/lib/server/store";
import { addAnswer, answerGaps, listAnswers, updateAnswer } from "@/lib/server/answers";
import { readProfile, writeProfile } from "@/lib/server/profile";
import { readSuggestions } from "@/lib/server/suggestions";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const pendingFile = () => path.join(localDir, "pending-answers.json");

function readPending(): Record<string, unknown>[] {
  const store = readJson<{ entries?: Record<string, unknown>[]; items?: Record<string, unknown>[] }>(pendingFile(), {
    entries: [],
  });
  return Array.isArray(store.entries) ? store.entries : Array.isArray(store.items) ? store.items : [];
}

/** Everything the engine knows, in one object, so it can be copied in one go. */
export function GET() {
  return handle(() => {
    let profile: Record<string, unknown> | null = null;
    try {
      profile = readProfile();
    } catch (error) {
      if (!(error instanceof StoreError) || error.status !== 404) throw error;
    }
    const gaps = answerGaps();
    return json({
      exportedAt: isoNow(),
      profile,
      answered: listAnswers(),
      unanswered: gaps.pending,
      repeated: gaps.gaps,
      pendingResume: readSuggestions().items.filter((item) => item.status === "pending"),
      pendingAnswers: readPending(),
    });
  });
}

/**
 * Quick add: paste one JSON object with a profile and any answers. Answers are
 * merged by label, so a pasted list never makes duplicates.
 */
export async function POST(request: Request) {
  return handle(async () => {
    const input = await body(request);
    const result = { profile: false, answers: 0, pendingAnswers: 0 };

    if (input.profile !== undefined) {
      writeProfile(input.profile);
      result.profile = true;
    }

    const answers = Array.isArray(input.answered) ? input.answered : Array.isArray(input.answers) ? input.answers : [];
    const existing = new Map(listAnswers().map((entry) => [entry.label.trim().toLowerCase(), entry]));
    for (const raw of answers.slice(0, 500)) {
      if (!raw || typeof raw !== "object") continue;
      const entry = raw as Record<string, unknown>;
      const label = text(entry.label ?? entry.question, 300);
      if (!label) continue;
      const value = String(entry.value ?? entry.answer ?? "");
      const status = ["prefer_not_to_disclose", "not_applicable"].includes(String(entry.status))
        ? String(entry.status)
        : "answered";
      if (status === "answered" && !value.trim()) continue;
      const payload = {
        label,
        value,
        status,
        source: text(entry.source, 120) || "bulk import",
        sensitivity: text(entry.sensitivity, 40) || "none",
        domain: entry.domain ? text(entry.domain, 120) : null,
        keywords: Array.isArray(entry.keywords) ? entry.keywords.map(String) : [],
        confirmed: true,
      };
      const match = existing.get(label.trim().toLowerCase());
      try {
        if (match) {
          const updated = updateAnswer(match.id, payload);
          existing.set(label.trim().toLowerCase(), updated);
        } else {
          const added = addAnswer(payload);
          existing.set(label.trim().toLowerCase(), added);
        }
        result.answers += 1;
      } catch {
        // A single bad answer must not stop the rest of the import.
      }
    }

    const pending = Array.isArray(input.pendingAnswers)
      ? input.pendingAnswers
      : Array.isArray(input.unanswered)
        ? input.unanswered
        : [];
    if (pending.length > 0) {
      const current = readJson<Record<string, unknown>>(pendingFile(), {});
      const entries = readPending();
      const byLabel = new Map(entries.map((entry) => [text(entry.label ?? entry.question, 300).toLowerCase(), entry]));
      for (const raw of pending.slice(0, 500)) {
        if (!raw || typeof raw !== "object") continue;
        const entry = raw as Record<string, unknown>;
        const label = text(entry.label ?? entry.question, 300);
        if (!label) continue;
        byLabel.set(label.toLowerCase(), { ...entry, label });
        result.pendingAnswers += 1;
      }
      writeJsonAtomic(pendingFile(), { ...current, entries: [...byLabel.values()] });
    }

    return json(result);
  });
}
