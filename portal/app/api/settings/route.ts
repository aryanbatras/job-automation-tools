import { DEFAULT_SETTINGS, patchSettings, readSettings } from "@/lib/server/settings";
import { body, handle, json } from "@/lib/server/route";
import { publishChange } from "@/lib/server/events";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(() => json({ settings: readSettings(), defaults: DEFAULT_SETTINGS }));
}

export async function PATCH(request: Request) {
  return handle(async () => {
    const settings = patchSettings(await body(request));
    publishChange("settings", "settings");
    return json({ settings });
  });
}
