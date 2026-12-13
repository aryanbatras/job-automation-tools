import { dataPath, isoNow, readJson, StoreError, writeJsonAtomic } from "./store";

export type Mode = "scrape" | "review" | "auto";

export interface Settings {
  version: 1;
  defaultMode: Mode;
  limits: {
    maxPerRun: number;
    maxPerDay: number;
    maxFailures: number;
    stopOnUnknown: boolean;
  };
  agent: { name: string; model: string | null; steps: number };
  onboardedAt: string | null;
  updatedAt: string;
}

export const MODES: Mode[] = ["scrape", "review", "auto"];

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  defaultMode: "review",
  limits: { maxPerRun: 100, maxPerDay: 1000, maxFailures: 50, stopOnUnknown: true },
  agent: { name: "job-runner", model: "opencode/deepseek-v4.1-flash-free", steps: 500 },
  onboardedAt: null,
  updatedAt: new Date(0).toISOString(),
};

const file = () => dataPath("settings.json");

const int = (value: unknown, min: number, max: number) =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

export function readSettings(): Settings {
  const stored = readJson<Partial<Settings>>(file(), {});
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    limits: { ...DEFAULT_SETTINGS.limits, ...(stored.limits ?? {}) },
    agent: { ...DEFAULT_SETTINGS.agent, ...(stored.agent ?? {}) },
    onboardedAt: stored.onboardedAt ?? null,
  };
}

export function validateSettings(input: unknown): string[] {
  if (!input || typeof input !== "object" || Array.isArray(input)) return ["$"];
  const value = input as Record<string, unknown>;
  const errors: string[] = [];
  if (value.defaultMode !== undefined && !MODES.includes(value.defaultMode as Mode)) errors.push("defaultMode");
  if (value.limits !== undefined) {
    const limits = value.limits as Record<string, unknown>;
    if (!limits || typeof limits !== "object" || Array.isArray(limits)) {
      errors.push("limits");
    } else {
      // A patch may send only the limits it changes.
      if (limits.maxPerRun !== undefined && !int(limits.maxPerRun, 1, 500)) errors.push("limits.maxPerRun");
      if (limits.maxPerDay !== undefined && !int(limits.maxPerDay, 1, 5000)) errors.push("limits.maxPerDay");
      if (limits.maxFailures !== undefined && !int(limits.maxFailures, 0, 100)) errors.push("limits.maxFailures");
      if (limits.stopOnUnknown !== undefined && typeof limits.stopOnUnknown !== "boolean") {
        errors.push("limits.stopOnUnknown");
      }
    }
  }
  if (value.agent !== undefined) {
    const agent = value.agent as Record<string, unknown>;
    if (!agent || typeof agent !== "object" || Array.isArray(agent)) {
      errors.push("agent");
    } else {
      if (agent.name !== undefined && typeof agent.name !== "string") errors.push("agent.name");
      if (agent.model !== undefined && agent.model !== null && typeof agent.model !== "string") {
        errors.push("agent.model");
      }
      if (agent.steps !== undefined && !int(agent.steps, 10, 2000)) errors.push("agent.steps");
    }
  }
  if (value.onboarded !== undefined && typeof value.onboarded !== "boolean") errors.push("onboarded");
  return errors;
}

export function patchSettings(patch: unknown): Settings {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new StoreError(400, "invalid_body");
  const errors = validateSettings(patch);
  if (errors.length > 0) throw new StoreError(422, "invalid_settings", { errors });
  const current = readSettings();
  const value = patch as Partial<Settings> & { onboarded?: boolean };
  const next: Settings = {
    ...current,
    ...value,
    version: 1,
    limits: { ...current.limits, ...(value.limits ?? {}) },
    agent: { ...current.agent, ...(value.agent ?? {}) },
    onboardedAt: value.onboarded === true ? current.onboardedAt ?? isoNow() : current.onboardedAt,
    updatedAt: isoNow(),
  };
  delete (next as unknown as Record<string, unknown>).onboarded;
  writeJsonAtomic(file(), next);
  return next;
}
