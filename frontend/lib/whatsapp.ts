import { carName } from "./format";
import type { Vehicle } from "./types";

/**
 * The WhatsApp message that opens when a buyer taps "Chat on WhatsApp" on a
 * car.
 *
 * WhatsApp only turns a URL in the text into a card with a picture when the
 * page behind it advertises an image (Open Graph / og:image), so the message
 * carries the listing's own link. `/api/og/car/<id>` serves that card with the
 * car's photo, and falls back to the listing's own page for anything it cannot
 * draw. We never rely on putting a raw image URL in the text: WhatsApp shows
 * that as plain text on desktop and does not fetch it for privacy.
 */

/** `link` is the absolute listing URL, the thing WhatsApp builds the card from. */
export function carChatMessage(car: Vehicle, link: string, note?: string): string {
  const intro = note ?? `Hello, I'm interested in your ${carName(car.make, car.model)} on Kigali Car's Trade.`;
  return `${intro}\n${link}`;
}

/**
 * The public base for links shared outside the site. The browser cannot know
 * the deployment's real domain, so the configured site URL is used; a build
 * without it falls back to whatever origin is serving the page.
 */
export function shareBaseUrl(): string {
  const configured = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
  if (/^https?:\/\//i.test(configured)) return configured;
  if (typeof window !== "undefined" && window.location.origin) return window.location.origin.replace(/\/+$/, "");
  return "";
}

/** The absolute link to a listing, `base` first (a base with no protocol is dropped). */
export function carShareLink(id: string, base = shareBaseUrl()): string {
  const origin = /^https?:\/\//i.test(base.trim()) ? base.trim().replace(/\/+$/, "") : "";
  return `${origin}/cars/${id}`;
}
