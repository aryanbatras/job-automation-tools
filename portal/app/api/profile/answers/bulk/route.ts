import { addAnswer, listAnswers } from "@/lib/server/answers";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";
import { StoreError } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const STATUSES = ["prefer_not_to_disclose", "not_applicable"] as const;

/**
 * Answer many waiting questions with one status. The same value means the same
 * thing for each question, so one request is safe. A label that already has an
 * answer is left alone.
 */
export async function POST(request: Request) {
  return handle(async () => {
    const input = await body(request);
    const labels = Array.isArray(input.labels)
      ? [...new Set(input.labels.map((label) => String(label).trim()).filter(Boolean))].slice(0, 200)
      : [];
    const status = String(input.status ?? "");
    if (labels.length === 0) throw new StoreError(422, "labels_required");
    if (!STATUSES.includes(status as (typeof STATUSES)[number])) throw new StoreError(422, "status_invalid");

    const existing = new Set(listAnswers().map((entry) => entry.label.trim().toLowerCase()));
    const added = [];
    for (const label of labels) {
      if (existing.has(label.toLowerCase())) continue;
      added.push(
        addAnswer({
          label,
          value: "",
          status,
          source: "bulk status",
          sensitivity: "none",
          confirmed: true,
        }),
      );
      existing.add(label.toLowerCase());
    }
    if (added.length > 0) publishChange("profile", "answer-bank");
    return json({ added: added.length, skipped: labels.length - added.length, entries: added }, { status: 201 });
  });
}
