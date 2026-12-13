import { listModels, listProviders } from "@/lib/server/chat";
import { handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return handle(async () => {
    const [models, providers] = await Promise.all([listModels(), Promise.resolve(listProviders())]);
    return json({ models, providers });
  });
}
