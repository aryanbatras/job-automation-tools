import fs from "node:fs";
import { getRun, runLogPath } from "@/lib/server/runs";
import { handle } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    getRun(id);
    const file = runLogPath(id);
    const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    return new Response(text, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Content-Disposition": `attachment; filename="${id}.ndjson"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
