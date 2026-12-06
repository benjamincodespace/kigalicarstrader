import { NextResponse, type NextRequest } from "next/server";

/**
 * The Go API resolves the client IP from X-Forwarded-For, but the Worker is the
 * one connecting to it, so without this every request would arrive from a
 * Cloudflare address: rate limiting, view de-duplication and the contact
 * tracker would see one shared client.
 *
 * Cloudflare exposes the visitor as CF-Connecting-IP, so copy it into the chain
 * before the rewrite runs. The header is overwritten rather than appended so a
 * client cannot prepend a forged address. Next appends its own hop afterwards.
 */
export function middleware(request: NextRequest) {
  const visitor = request.headers.get("cf-connecting-ip");
  if (!visitor) return NextResponse.next(); // local `next dev`: nothing to relay.

  const headers = new Headers(request.headers);
  headers.set("x-forwarded-for", visitor);
  // The API sets the session cookie Secure from this header.
  if (!headers.has("x-forwarded-proto")) {
    headers.set("x-forwarded-proto", new URL(request.url).protocol.replace(":", ""));
  }
  return NextResponse.next({ request: { headers } });
}

// Only the API proxy needs this; pages keep their normal caching behaviour.
export const config = { matcher: "/api/:path*" };
