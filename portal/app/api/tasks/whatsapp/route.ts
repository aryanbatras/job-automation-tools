import { prepareWhatsAppTask } from "@/lib/server/task-bridge";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body(request);
    return json(prepareWhatsAppTask(String(input.runId ?? "")));
  });
}
