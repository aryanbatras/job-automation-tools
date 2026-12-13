import { createBackup, restoreBackup } from "@/lib/server/backup";
import { publishChange } from "@/lib/server/events";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(() => {
    const backup = createBackup();
    const stamp = backup.createdAt.slice(0, 10);
    return json(backup, {
      headers: {
        "content-disposition": `attachment; filename="portal-data-${stamp}.json"`,
        "cache-control": "no-store",
      },
    });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const result = restoreBackup(await body(request));
    publishChange("settings", "backup-restored");
    return json(result);
  });
}
