import { NextResponse } from "next/server";
import { StoreError } from "./store";

export function json(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, {
    ...init,
    headers: { "Cache-Control": "no-store", ...(init?.headers ?? {}) },
  });
}

export function fail(reason: string, status = 400, details?: unknown) {
  return json(details === undefined ? { error: reason } : { error: reason, details }, { status });
}

/**
 * Every API route goes through here. The app is loopback-only; the Host guard
 * in middleware.ts rejects everything else.
 */
export async function handle(
  work: () => Promise<Response> | Response,
  _options: { public?: boolean } = {},
): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof StoreError) return fail(error.reason, error.status, error.details);
    const message = error instanceof Error ? error.message : "unknown_error";
    return fail("server_error", 500, { message });
  }
}

export async function body(request: Request): Promise<Record<string, unknown>> {
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    throw new StoreError(400, "invalid_json");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new StoreError(400, "invalid_body");
  return parsed as Record<string, unknown>;
}

export function query(request: Request) {
  return new URL(request.url).searchParams;
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
