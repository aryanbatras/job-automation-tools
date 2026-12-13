import { resumeRun } from "@/lib/server/runner";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const input = await body(request);
    return json({ run: resumeRun(id, String(input.message ?? "")) });
  });
}
