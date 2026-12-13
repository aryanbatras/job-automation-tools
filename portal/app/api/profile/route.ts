import { profileCompleteness, readProfile, writeProfile } from "@/lib/server/profile";
import { runPreflight } from "@/lib/server/preflight";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(async () => {
    const profile = readProfile();
    return json({
      profile,
      preflight: await runPreflight(),
      completeness: profileCompleteness(profile),
    });
  });
}

export async function PUT(request: Request) {
  return handle(async () => {
    const profile = writeProfile(await body(request));
    publishChange("profile", "profile");
    return json({ profile, preflight: await runPreflight() });
  });
}
