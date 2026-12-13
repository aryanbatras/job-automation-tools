import { publicEmailConfig, saveEmailConfig } from "@/lib/server/email";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(() => json({ config: publicEmailConfig() }));
}

export async function PUT(request: Request) {
  return handle(async () => {
    const config = saveEmailConfig(await body(request));
    publishChange("email", "config");
    return json({ config });
  });
}
