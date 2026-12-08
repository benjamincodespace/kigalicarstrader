import { carName } from "./format";
import type { Vehicle } from "./types";

/**
 * The WhatsApp message that opens when a buyer taps "Chat on WhatsApp" on a
 * car.
 *
 * WhatsApp only turns a URL in the text into a card with a picture when the
 * page behind it advertises an image (Open Graph / og:image), so the message
 * leads with the listing's own link and the card draws the car's photo. The
 * photo's own link follows on a separate line so the picture can also be
 * opened on its own; WhatsApp previews the first link only, so the card stays
 * the listing, not a bare image.
 */

/** A photo reference as a link WhatsApp will open, resolved against the listing's origin. */
function photoLink(photo: string | null | undefined, origin: string): string {
  const value = photo?.trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("/") && origin) return `${origin}${value}`;
  return "";
}

/**
 * `link` is the absolute listing URL, the thing WhatsApp builds the card from;
 * `photo` is the car's photo, added on its own line when it is linkable.
 */
export function carChatMessage(car: Vehicle, link: string, note?: string, photo?: string | null): string {
  const intro = note ?? `Hello, I'm interested in your ${carName(car.make, car.model)} on Kigali Car's Trade.`;
  const origin = /^https?:\/\//i.test(link) ? link.replace(/\/+$/, "").replace(/^(https?:\/\/[^/]+).*$/i, "$1") : "";
  const image = photoLink(photo, origin);
  return image ? `${intro}\n${link}\n${image}` : `${intro}\n${link}`;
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
