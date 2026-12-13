import { getRun } from "@/lib/server/runs";
import { handle } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Save one run to a file. The journal already holds its public record. */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const run = getRun(id);
    return new Response(JSON.stringify(run, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="run-${id}.json"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
