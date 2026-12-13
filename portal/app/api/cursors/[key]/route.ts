import { advanceCursor, getCursor, resetCursor } from "@/lib/server/cursors";
import { body, handle, json } from "@/lib/server/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(_request: Request, context: { params: Promise<{ key: string }> }) {
  return handle(async () => {
    const { key } = await context.params;
    return json({ cursor: getCursor(key) });
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ key: string }> }) {
  return handle(async () => {
    const { key } = await context.params;
    const input = await body(request);
    return json({
      cursor: advanceCursor({
        key,
        source: input.source as never,
        keyword: input.keyword === undefined ? undefined : String(input.keyword),
        filters: input.filters,
        page: input.page === undefined ? undefined : Number(input.page),
        seenIds: input.seenIds,
        lastRunId: input.lastRunId === undefined ? undefined : String(input.lastRunId),
        exhausted: input.exhausted === true,
      }),
    });
  });
}

export function DELETE(_request: Request, context: { params: Promise<{ key: string }> }) {
  return handle(async () => {
    const { key } = await context.params;
    return json({ cursor: resetCursor(key) });
  });
}
