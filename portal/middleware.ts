import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, isLocalNetworkHost, isLoopbackHost, isTunnelHost, tokenMatches } from "@/lib/access";

/**
 * Access guard.
 *
 * Loopback is always allowed. A phone on the same Wi-Fi or hotspot, and any
 * public tunnel host, must carry the access key: first in the URL, then in a
 * cookie. A tunnel host is never treated as loopback, even though cloudflared
 * connects to the server from 127.0.0.1, because the Host header is the public
 * name.
 *
 * The Host check also stops DNS rebinding: a rebound hostname arrives with its
 * own Host header, which is neither loopback, a local network name, nor a
 * configured tunnel.
 */

function deny(reason: string): NextResponse {
  const body =
    reason === "key"
      ? "This device is not paired. Open the pairing link, or scan the QR code in Settings → Phone access on the laptop."
      : "This address is not allowed.";
  const hint =
    reason === "key"
      ? "The portal accepts loopback and paired devices only."
      : "Use the pairing link from the laptop, or the tunnel URL with its key.";
  return new NextResponse(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not paired</title><body style="font:16px/1.5 system-ui;margin:3rem auto;max-width:32rem;padding:0 1.5rem"><h1 style="font-size:1.25rem">${body}</h1><p style="color:#666">${hint}</p>`, {
    status: 403,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}

function sameOrigin(request: NextRequest, host: string): boolean {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).host !== host) return false;
    } catch {
      return false;
    }
  }
  const site = request.headers.get("sec-fetch-site");
  return !site || site === "same-origin" || site === "none";
}

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const host = request.headers.get("host") ?? "";
  if (isLoopbackHost(host)) return NextResponse.next({ request });

  const tunnel = isTunnelHost(host);
  if (!tunnel && !isLocalNetworkHost(host)) return deny("host");

  // A proxy (cloudflared) connects over plain HTTP from loopback. The browser
  // still uses HTTPS, so the cookie and the redirect must say so.
  const https = request.headers.get("x-forwarded-proto") === "https";

  const key = process.env.PORTAL_ACCESS_KEY ?? "";
  const cookie = request.cookies.get(ACCESS_COOKIE)?.value;
  const queryKey = request.nextUrl.searchParams.get("k");
  const cookieValid = tokenMatches(cookie, key);

  if (!cookieValid) {
    if (!tokenMatches(queryKey, key)) return deny("key");
    // Swap the key for a cookie so the bookmark never carries it again.
    const cleaned = request.nextUrl.clone();
    cleaned.searchParams.delete("k");
    if (https) cleaned.protocol = "https:";
    const response = NextResponse.redirect(cleaned);
    response.cookies.set(ACCESS_COOKIE, key, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      secure: https,
    });
    return response;
  }

  if (request.method.toUpperCase() !== "GET" && !sameOrigin(request, host)) return deny("origin");

  return NextResponse.next({ request });
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2)$).*)",
  ],
};
