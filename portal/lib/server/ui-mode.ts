import { cookies } from "next/headers";

export type UiMode = "ai" | "manual";

export const UI_MODE_COOKIE = "job-automate:mode";

/**
 * The interface mode. AI mode shows model-driven features. Manual mode shows
 * only deterministic, hand-driven features. The default is AI.
 */
export async function readUiMode(): Promise<UiMode> {
  const store = await cookies();
  return store.get(UI_MODE_COOKIE)?.value === "manual" ? "manual" : "ai";
}
