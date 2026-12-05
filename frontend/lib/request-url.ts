import { headers } from "next/headers";
import { SITE_URL } from "./seo";

/**
 * The origin the current request arrived on — the address a crawler will
 * actually fetch.
 *
 * Link previews on WhatsApp, Facebook and Instagram are built from the absolute
 * URLs in the page's Open Graph tags. Those must live on the host that really
 * answers: if they name a domain that is not pointed at the deployment yet, the
 * preview arrives with no photo at all. Reading the request's own host keeps
 * every shared listing's image reachable on production, on a Vercel preview and
 * on localhost, and it follows a custom domain the moment it starts serving.
 *
 * Server only (it reads request headers); call it from metadata or a layout.
 */
export async function requestBaseUrl(): Promise<string> {
  try {
    const h = await headers();
    const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0]?.trim();
    if (host) {
      const loopback = host.startsWith("localhost") || host.startsWith("127.") || host.startsWith("[::1]");
      const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim() || (loopback ? "http" : "https");
      return `${proto}://${host}`;
    }
  } catch {
    // Outside a request (a build-time render): fall back to the configured site.
  }
  return SITE_URL;
}
