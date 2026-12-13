import fs from "node:fs";
import path from "node:path";
import { isoNow, localDir, StoreError, writeJsonAtomic } from "./store";

export type ProfileStatus = "answered" | "prefer_not_to_disclose" | "not_applicable" | "unanswered";
export const PROFILE_STATUSES: ProfileStatus[] = ["answered", "prefer_not_to_disclose", "not_applicable", "unanswered"];

const TOP_LEVEL = new Set([
  "version",
  "onboarding",
  "identity",
  "contact",
  "resume",
  "links",
  "employment",
  "education",
  "skills",
  "certifications",
  "preferences",
  "sensitive",
]);

const SENSITIVE = [
  "workAuthorization",
  "sponsorship",
  "criminalHistory",
  "disability",
  "veteranStatus",
  "eeoDemographics",
] as const;

const file = () => path.join(localDir, "profile.json");
const backup = () => path.join(localDir, "profile.json.bak");

export type Profile = Record<string, unknown>;

export function readProfile(): Profile {
  try {
    const value = JSON.parse(fs.readFileSync(file(), "utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new StoreError(422, "profile_invalid");
    return value as Profile;
  } catch (error) {
    if (error instanceof StoreError) throw error;
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new StoreError(404, "profile_missing");
    throw new StoreError(422, "profile_unreadable");
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

export function validateProfile(input: unknown): string[] {
  if (!isRecord(input)) return ["$"];
  const errors: string[] = [];
  for (const key of Object.keys(input)) if (!TOP_LEVEL.has(key)) errors.push(key);
  if (input.version !== 1) errors.push("version");
  if (!isRecord(input.onboarding) || typeof input.onboarding.confirmed !== "boolean") errors.push("onboarding.confirmed");
  const sensitive = input.sensitive;
  if (!isRecord(sensitive)) {
    errors.push("sensitive");
  } else {
    for (const key of SENSITIVE) {
      const entry = sensitive[key];
      if (!isRecord(entry)) {
        errors.push(`sensitive.${key}`);
        continue;
      }
      if (!PROFILE_STATUSES.includes(entry.status as ProfileStatus)) {
        errors.push(`sensitive.${key}.status`);
        continue;
      }
      if (entry.status === "answered" && (typeof entry.value !== "string" || !entry.value.trim())) {
        errors.push(`sensitive.${key}.value`);
      }
    }
  }
  return errors;
}

export function writeProfile(profile: unknown): Profile {
  const errors = validateProfile(profile);
  if (errors.length > 0) throw new StoreError(422, "invalid_profile", { errors });
  try {
    fs.copyFileSync(file(), backup());
    fs.chmodSync(backup(), 0o600);
  } catch {
    // The first write has no previous file to back up.
  }
  writeJsonAtomic(file(), profile);
  return profile as Profile;
}

export function getPath(profile: unknown, dotted: string): unknown {
  const parts = dotted.replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean);
  let cursor: unknown = profile;
  for (const part of parts) {
    if (Array.isArray(cursor)) {
      const index = Number(part);
      if (!Number.isInteger(index) || index < 0 || index >= cursor.length) return undefined;
      cursor = cursor[index];
    } else if (isRecord(cursor)) {
      cursor = cursor[part];
    } else {
      return undefined;
    }
  }
  return cursor;
}

export function applySuggestion(dotted: string, value: unknown): Profile {
  if (!/^[a-zA-Z0-9_.[\]]+$/.test(dotted) || dotted.includes("..")) {
    throw new StoreError(422, "invalid_suggestion_path");
  }
  if (/^sensitive\./.test(dotted)) throw new StoreError(422, "suggestion_sensitive_blocked");
  const profile = readProfile();
  const parts = dotted.replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean);
  let cursor: Record<string, unknown> | unknown[] = profile;
  for (let index = 0; index < parts.length - 1; index += 1) {
    const key = parts[index];
    const next = Array.isArray(cursor) ? cursor[Number(key)] : cursor[key];
    if (next === undefined) {
      const container: Record<string, unknown> | unknown[] = /^\d+$/.test(parts[index + 1]) ? [] : {};
      if (Array.isArray(cursor)) cursor[Number(key)] = container;
      else cursor[key] = container;
      cursor = container;
      continue;
    }
    if (!isRecord(next) && !Array.isArray(next)) throw new StoreError(422, "suggestion_path_not_container");
    cursor = next as Record<string, unknown> | unknown[];
  }
  const last = parts[parts.length - 1];
  if (Array.isArray(cursor)) cursor[Number(last)] = value;
  else cursor[last] = value;
  return writeProfile(profile);
}

const LEAF_SECTIONS = ["identity", "contact", "links", "employment", "education", "skills", "preferences"] as const;

function statusOf(value: unknown): ProfileStatus {
  if (isRecord(value) && PROFILE_STATUSES.includes(value.status as ProfileStatus)) return value.status as ProfileStatus;
  return "unanswered";
}

export function profileCompleteness(profile: Profile = readProfile()) {
  const sections: Record<string, string> = {};
  let answered = 0;
  let total = 0;

  for (const section of LEAF_SECTIONS) {
    const value = profile[section];
    if (!isRecord(value)) continue;
    // A confirmed section status covers its whole list, even when individual
    // items carry no status of their own.
    if (statusOf(value) !== "unanswered") {
      const count = Array.isArray(value.items) ? Math.max(value.items.length, 1) : 1;
      total += count;
      answered += count;
      sections[section] = "ok";
      continue;
    }
    let sectionTotal = 0;
    let sectionAnswered = 0;
    const bump = (entry: unknown) => {
      if (isRecord(entry)) {
        sectionTotal += 1;
        if (statusOf(entry) !== "unanswered") sectionAnswered += 1;
        return;
      }
      if (typeof entry === "string") {
        sectionTotal += 1;
        if (entry.trim()) sectionAnswered += 1;
        return;
      }
      if (Array.isArray(entry)) {
        sectionTotal += 1;
        if (entry.length > 0) sectionAnswered += 1;
      }
    };
    if (Array.isArray(value.items)) value.items.forEach(bump);
    else Object.values(value).forEach(bump);
    total += sectionTotal;
    answered += sectionAnswered;
    sections[section] =
      sectionTotal === 0 ? "empty" : sectionAnswered === sectionTotal ? "ok" : "incomplete";
  }

  const sensitive = profile.sensitive;
  if (isRecord(sensitive)) {
    const entries = Object.values(sensitive).filter(isRecord);
    for (const entry of entries) {
      total += 1;
      if (statusOf(entry) !== "unanswered") answered += 1;
    }
    sections.sensitive = entries.every((entry) => statusOf(entry) !== "unanswered") ? "ok" : "incomplete";
  }

  return { answered, total, sections, updatedAt: isoNow() };
}

export function sensitiveSummary(profile: Profile = readProfile()) {
  const sensitive = isRecord(profile.sensitive) ? profile.sensitive : {};
  return Object.fromEntries(
    SENSITIVE.map((key) => {
      const entry = isRecord(sensitive[key]) ? sensitive[key] : {};
      return [key, statusOf(entry)];
    }),
  );
}
