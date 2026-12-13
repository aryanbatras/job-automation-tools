import { queueJob } from "@/lib/server/jobs";
import { publishChange } from "@/lib/server/events";
import { handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    let override = false;
    try {
      const input = (await request.json()) as { override?: boolean };
      override = input?.override === true;
    } catch {
      override = false;
    }
    const job = queueJob(id, override);
    publishChange("job", id);
    return json({ job });
  });
}
