import path from "node:path";
import { isoNow, localDir, readJson, StoreError, writeJsonAtomic } from "@/lib/server/store";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const file = () => path.join(localDir, "preferences.json");
const DATE_POSTED = ["24h", "7d", "30d", "any"];
const EXPERIENCE = ["internship", "entry", "associate", "mid_senior", "director", "executive"];
const WHATSAPP_MODES = ["scan", "collect", "review"];

function words(value: unknown, max: number, maxLength: number): string[] {
  if (!Array.isArray(value) || value.length > max) throw new Error("invalid");
  return value.map((item) => String(item).trim()).filter(Boolean).slice(0, max).map((item) => item.slice(0, maxLength));
}

export function GET() {
  return handle(() =>
    json({
      preferences: readJson(file(), {}),
      sitePolicies: readJson(path.join(localDir, "site-policies.json"), {}),
    }),
  );
}

export async function PATCH(request: Request) {
  return handle(async () => {
    const input = await body(request);
    const search = input.search as Record<string, unknown> | undefined;
    const whatsapp = input.whatsapp as Record<string, unknown> | undefined;
    if (!search && !whatsapp) throw new StoreError(400, "search_or_whatsapp_required");
    const errors: string[] = [];
    const next: Record<string, unknown> = {};
    const nextWhatsApp: Record<string, unknown> = {};

    if (search) {
      if (typeof search !== "object" || Array.isArray(search)) throw new StoreError(400, "search_required");
      if (search.keywords !== undefined) {
        if (!Array.isArray(search.keywords) || search.keywords.length > 20) errors.push("keywords");
        else next.keywords = search.keywords.map((word) => String(word).trim()).filter(Boolean).slice(0, 20);
      }
      if (search.excludeWords !== undefined) {
        if (!Array.isArray(search.excludeWords) || search.excludeWords.length > 30) errors.push("excludeWords");
        else next.excludeWords = search.excludeWords.map((word) => String(word).trim()).filter(Boolean).slice(0, 30);
      }
      for (const pool of ["keywordPool", "negativePool"] as const) {
        if (search[pool] === undefined) continue;
        if (!Array.isArray(search[pool]) || search[pool].length > 80) {
          errors.push(pool);
        } else {
          next[pool] = [...new Set((search[pool] as unknown[]).map((word) => String(word).trim()).filter(Boolean))]
            .map((word) => word.slice(0, 60))
            .slice(0, 80);
        }
      }
      if (search.location !== undefined) next.location = String(search.location).slice(0, 120);
      for (const key of ["remoteOnly", "easyApplyOnly"] as const) {
        if (search[key] !== undefined) {
          if (typeof search[key] !== "boolean") errors.push(key);
          else next[key] = search[key];
        }
      }
      if (search.datePosted !== undefined) {
        if (!DATE_POSTED.includes(String(search.datePosted))) errors.push("datePosted");
        else next.datePosted = String(search.datePosted);
      }
      for (const key of ["maxPages", "maxApplications", "maxAttempts"] as const) {
        if (search[key] !== undefined) {
          const value = Number(search[key]);
          if (!Number.isInteger(value) || value < 1 || value > 100) errors.push(key);
          else next[key] = value;
        }
      }
      if (search.experienceLevels !== undefined) {
        if (!Array.isArray(search.experienceLevels) || search.experienceLevels.some((level) => !EXPERIENCE.includes(String(level)))) {
          errors.push("experienceLevels");
        } else {
          next.experienceLevels = search.experienceLevels.map(String);
        }
      }
    }

    if (whatsapp) {
      if (typeof whatsapp !== "object" || Array.isArray(whatsapp)) throw new StoreError(400, "whatsapp_required");
      for (const key of ["channels", "filters"] as const) {
        if (whatsapp[key] === undefined) continue;
        try {
          nextWhatsApp[key] = words(whatsapp[key], 20, key === "channels" ? 80 : 40);
        } catch {
          errors.push(`whatsapp.${key}`);
        }
      }
      for (const key of ["remoteOnly", "linksOnly"] as const) {
        if (whatsapp[key] === undefined) continue;
        if (typeof whatsapp[key] !== "boolean") errors.push(`whatsapp.${key}`);
        else nextWhatsApp[key] = whatsapp[key];
      }
      if (whatsapp.mode !== undefined) {
        if (!WHATSAPP_MODES.includes(String(whatsapp.mode))) errors.push("whatsapp.mode");
        else nextWhatsApp.mode = String(whatsapp.mode);
      }
      if (whatsapp.sinceDays !== undefined) {
        const days = Number(whatsapp.sinceDays);
        if (!Number.isInteger(days) || days < 0 || days > 365) errors.push("whatsapp.sinceDays");
        else nextWhatsApp.sinceDays = days;
      }
    }

    if (errors.length > 0) throw new StoreError(422, "invalid_preferences", { errors });

    const current = readJson<Record<string, unknown>>(file(), {});
    const merged: Record<string, unknown> = { ...current, updatedAt: isoNow() };
    if (search) {
      merged.search = { ...((current.search ?? {}) as Record<string, unknown>), ...next };
    }
    if (whatsapp) {
      merged.whatsapp = { ...((current.whatsapp ?? {}) as Record<string, unknown>), ...nextWhatsApp };
    }
    writeJsonAtomic(file(), merged);
    publishChange("settings", "preferences");
    return json({ preferences: merged });
  });
}
