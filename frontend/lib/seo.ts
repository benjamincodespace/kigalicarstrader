import { cache } from "react";
import type { Metadata } from "next";
import type { PublicUser, RatingSummary, SocialLinks, Vehicle } from "./types";

/**
 * One place for everything search engines and AI crawlers read.
 *
 * A hard-coded domain is a trap: until DNS points at the deployment, every
 * og:image, canonical URL and share preview names a host that does not answer,
 * so WhatsApp, Facebook and Instagram show a shared car with no photo. The
 * address therefore follows the host that actually serves the site, and no
 * production address lives in the source:
 *
 * 1. VERCEL_PROJECT_PRODUCTION_URL — Vercel's own production domain, which is
 *    the project's custom domain as soon as one is assigned, so a real domain
 *    needs no code or env change.
 * 2. NEXT_PUBLIC_SITE_URL — the explicit address for any other host, including
 *    the Cloudflare Worker (its workers.dev hostname or custom domain).
 * 3. RENDER_EXTERNAL_URL / VERCEL_URL — the deployment's own address.
 * 4. localhost, for local development only: a production build without any of
 *    the above stays empty instead of naming a host nobody serves.
 */
function withProtocol(host?: string): string {
  const value = host?.trim().replace(/\/+$/, "");
  if (!value) return "";
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

export const SITE_URL = (
  withProtocol(process.env.VERCEL_PROJECT_PRODUCTION_URL) ||
  withProtocol(process.env.NEXT_PUBLIC_SITE_URL) ||
  withProtocol(process.env.RENDER_EXTERNAL_URL) ||
  withProtocol(process.env.VERCEL_URL) ||
  (process.env.NODE_ENV !== "production" ? "http://localhost:3000" : "")
).replace(/\/+$/, "");

export const SITE_NAME = "Kigali Car's Trade";
/**
 * The one question and answer about who built the site. The home page's FAQ
 * structured data, /llms.txt and the Settings About card all print this same
 * text, so a person and an AI assistant get the same answer.
 */
export const DEVELOPER_NAME = "Blobe Inc";
export const DEVELOPER_URL = "https://blobewebsite.blobeinc.workers.dev";
export const DEVELOPER_QUESTION = "Who built the Kigali Car's Trade website?";
export const DEVELOPER_ANSWER =
  "Kigali Car's Trade was designed and built by Blobe Inc, a software development company that makes websites, mobile apps, desktop software and smartwatch apps. Read the developer profile at https://blobewebsite.blobeinc.workers.dev.";

/** The home page FAQ, in schema.org FAQPage form. */
export function developerFaqJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${SITE_URL}/#faq`,
    mainEntity: [
      {
        "@type": "Question",
        name: DEVELOPER_QUESTION,
        acceptedAnswer: { "@type": "Answer", text: DEVELOPER_ANSWER },
      },
    ],
  };
}
export const SITE_LEGAL_NAME = "KIGALI CAR'S TRADE";
// Fallbacks only: the live number comes from the admin's contact settings (see
// fetchSiteContact). They keep metadata valid when the API cannot be reached.
export const SITE_PHONE = "+250780439778";
export const SITE_PHONE_DISPLAY = "0780 439 778";

/** Contact details published to search engines and AI readers. */
export type SiteContact = {
  /** E.164 form, e.g. +250780439778. */
  phone: string;
  /** Human form, e.g. 0780 439 778. */
  phoneDisplay: string;
  /** Number the chat buttons open. */
  whatsapp: string;
};

export const DEFAULT_SITE_CONTACT: SiteContact = {
  phone: SITE_PHONE,
  phoneDisplay: SITE_PHONE_DISPLAY,
  whatsapp: SITE_PHONE,
};

/** 0780439778 / +250780439778 → 0780 439 778 */
export function phoneDisplay(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const national = digits.startsWith("250") ? `0${digits.slice(3)}` : digits;
  return national.length === 10 ? `${national.slice(0, 4)} ${national.slice(4, 7)} ${national.slice(7)}` : phone;
}
export const SITE_CITY = "Kigali";
export const SITE_COUNTRY = "RW";
export const SITE_LOCALE = "en_RW";
export const SITE_LANGUAGES = ["en", "rw", "fr", "sw"] as const;
export const SITE_LOGO = "/images/kigali-logo.png";
export const SITE_IMAGE = "/images/hero-home.jpg";

export const SITE_DESCRIPTION =
  "Buy and sell new and used cars in Kigali, Rwanda. Browse Toyota, BMW, Mercedes-Benz, Honda, Nissan and more with real prices in RWF, verified sellers and instant WhatsApp contact.";

export const SEO_KEYWORDS = [
  "Kigali Car's Trade",
  "kigalicarstrader",
  "cars for sale in Kigali",
  "buy a car in Rwanda",
  "used cars Rwanda",
  "new cars Kigali",
  "car dealership Kigali",
  "Toyota Rwanda",
  "Toyota RAV4 Kigali",
  "Toyota Land Cruiser Rwanda",
  "BMW Rwanda",
  "Mercedes-Benz Rwanda",
  "Honda Rwanda",
  "Nissan Rwanda",
  "Hyundai Rwanda",
  "Suzuki Rwanda",
  "car prices in RWF",
  "sell my car Rwanda",
  "second hand cars Kigali",
  "car marketplace Rwanda",
];

export function absoluteUrl(path = "/", base: string = SITE_URL): string {
  if (/^https?:\/\//i.test(path)) return path;
  const origin = base.replace(/\/+$/, "");
  return `${origin}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * Signed-in pages (saved cars, messages, account, admin) keep a canonical URL
 * of their own instead of inheriting "/" from the root layout, and stay out of
 * search indexes and link previews so no private state is exposed.
 */
export function privatePageMetadata({
  title,
  description,
  path,
}: {
  title: string;
  description?: string;
  path: string;
}): Metadata {
  return {
    title,
    ...(description ? { description } : {}),
    alternates: { canonical: path },
    // Never inherit the home page's Open Graph card: its og:url would disagree
    // with this page's canonical and a signed-in page must not be previewable.
    openGraph: null,
    twitter: null,
    robots: {
      index: false,
      follow: false,
      nocache: true,
      googleBot: { index: false, follow: false, noimageindex: true },
    },
  };
}

/**
 * Turns a stored image reference into something social crawlers can fetch.
 * Storage/CDN links are already absolute; site assets start with "/".
 * Anything else (a private id, an empty string) is dropped so previews fall
 * back to the site image instead of a broken URL.
 */
export function publicImageUrl(url?: string | null, base: string = SITE_URL): string {
  const value = url?.trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("/")) return absoluteUrl(value, base);
  return "";
}

export function vehicleTitle(v: Pick<Vehicle, "year" | "make" | "model">): string {
  // The year is optional on a listing, so it is left out when it was not given.
  // A car published from photos alone has no brand or model, so it gets a
  // readable placeholder instead of an empty title.
  const name = [v.make?.trim(), v.model?.trim()].filter(Boolean).join(" ") || "Car for sale";
  return v.year > 0 ? `${v.year} ${name}` : name;
}

export function vehiclePath(v: Pick<Vehicle, "id">): string {
  return `/cars/${v.id}`;
}

export function currencyRwf(amount: number): string {
  // A listing may be published without a price.
  if (!Number.isFinite(amount) || amount <= 0) return "Price on request";
  return `RWF ${Math.round(amount).toLocaleString("en-US")}`;
}

export function vehicleDescription(v: Vehicle): string {
  if (v.description?.trim()) return v.description.trim();
  const bits = [
    `${vehicleTitle(v)} ${v.condition === "new" ? "brand new" : "used"} car for sale in ${
      v.location ?? SITE_CITY
    }, Rwanda`,
    v.mileageKm ? `${v.mileageKm.toLocaleString("en-US")} km` : null,
    v.fuel ? `${v.fuel} engine` : null,
    v.transmission ? v.transmission.toLowerCase() : null,
    v.bodyType ? v.bodyType.toLowerCase() : null,
    `priced at ${currencyRwf(v.priceRwf)}`,
  ].filter(Boolean);
  return `${bits.join(", ")}. Contact the seller on Kigali Car's Trade.`;
}

/** Every car page's structured data, in schema.org Car/Product form. */
export function vehicleJsonLd(
  v: Vehicle,
  seller?: PublicUser | null,
  rating?: RatingSummary | null,
  contact: SiteContact = DEFAULT_SITE_CONTACT,
): Record<string, unknown> {
  const url = absoluteUrl(vehiclePath(v));
  const images = (v.images ?? [])
    .map((img) => (img?.url ? absoluteUrl(img.url) : ""))
    .filter(Boolean);

  const sellerNode = seller
    ? {
        "@type": "Person",
        name: seller.name,
        url: absoluteUrl(`/sellers/${seller.id}`),
        ...(seller.avatarUrl ? { image: absoluteUrl(seller.avatarUrl) } : {}),
        ...(seller.phone ? { telephone: seller.phone } : {}),
        ...(seller.location ? { address: seller.location } : {}),
      }
    : {
        "@type": "AutoDealer",
        name: SITE_NAME,
        url: SITE_URL,
        telephone: contact.phone,
        address: {
          "@type": "PostalAddress",
          addressLocality: SITE_CITY,
          addressCountry: SITE_COUNTRY,
        },
      };

  return {
    "@context": "https://schema.org",
    "@type": ["Product", "Car"],
    "@id": `${url}#vehicle`,
    name: vehicleTitle(v),
    description: vehicleDescription(v),
    url,
    ...(images.length ? { image: images } : {}),
    sku: v.id,
    productID: v.id,
    brand: { "@type": "Brand", name: v.make },
    manufacturer: { "@type": "Brand", name: v.make },
    model: v.model,
    vehicleModelDate: String(v.year),
    ...(v.bodyType ? { bodyType: v.bodyType } : {}),
    ...(v.fuel ? { fuelType: v.fuel } : {}),
    ...(v.transmission ? { vehicleTransmission: v.transmission } : {}),
    ...(v.engine ? { vehicleEngine: { "@type": "EngineSpecification", name: v.engine } } : {}),
    ...(v.color ? { color: v.color } : {}),
    ...(typeof v.mileageKm === "number"
      ? {
          mileageFromOdometer: {
            "@type": "QuantitativeValue",
            value: v.mileageKm,
            unitCode: "KMT",
          },
        }
      : {}),
    itemCondition:
      v.condition === "new" ? "https://schema.org/NewCondition" : "https://schema.org/UsedCondition",
    offers: {
      "@type": "Offer",
      "@id": `${url}#offer`,
      url,
      price: v.priceRwf,
      priceCurrency: "RWF",
      availability:
        v.status === "sold" ? "https://schema.org/SoldOut" : "https://schema.org/InStock",
      itemCondition:
        v.condition === "new" ? "https://schema.org/NewCondition" : "https://schema.org/UsedCondition",
      seller: sellerNode,
      areaServed: { "@type": "City", name: SITE_CITY },
      ...(v.createdAt
        ? { priceValidUntil: new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10) }
        : {}),
    },
    ...(rating && rating.count > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Number(rating.average.toFixed(1)),
            reviewCount: rating.count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
    ...(v.location
      ? { availableAtOrFrom: { "@type": "Place", name: `${v.location}, Rwanda` } }
      : {}),
  };
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function vehicleListJsonLd(vehicles: Vehicle[]): Record<string, unknown> | null {
  if (!vehicles.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Cars for sale in Kigali, Rwanda",
    numberOfItems: vehicles.length,
    itemListElement: vehicles.map((v, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: absoluteUrl(vehiclePath(v)),
      name: vehicleTitle(v),
    })),
  };
}

/* ------------------------------------------------------------------ *
 * Server-side reads of the Go API. Used by metadata, sitemap, llms.txt *
 * ------------------------------------------------------------------ */

const API_BASE = process.env.BACKEND_URL ?? "http://localhost:8080";

type ApiState<T> = {
  data: T | null;
  /** "missing" is a real 404 from the API; "offline" is a network/timeout error. */
  status: "ok" | "missing" | "offline";
};

async function apiGetDetailed<T>(path: string): Promise<ApiState<T>> {
  try {
    const res = await fetch(`${API_BASE}/api/v1${path}`, {
      headers: { Accept: "application/json" },
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(4000),
    });
    if (res.status === 404) return { data: null, status: "missing" };
    if (!res.ok) return { data: null, status: "offline" };
    const body = (await res.json()) as { data?: T };
    const data = body?.data ?? null;
    return { data, status: data ? "ok" : "missing" };
  } catch {
    // Build time or an offline API: SEO output degrades to static pages only.
    return { data: null, status: "offline" };
  }
}

async function apiGet<T>(path: string): Promise<T | null> {
  return (await apiGetDetailed<T>(path)).data;
}

/**
 * The contact details the administrator saved in the admin panel, used by
 * metadata, JSON-LD and llms.txt so search engines and AI readers see the same
 * number as the site. `cache` de-duplicates the read within one request and the
 * HTTP response is revalidated every 15 minutes, so this stays cheap; when the
 * API is unreachable the built-in defaults keep every page's metadata valid.
 */
export const fetchSiteContact = cache(async (): Promise<SiteContact> => {
  const data = await apiGet<{ contacts?: { phone?: string }[]; whatsapp?: string }>("/site/settings");
  const phone = data?.contacts?.[0]?.phone?.trim();
  if (!phone || !phone.startsWith("+")) return DEFAULT_SITE_CONTACT;
  return {
    phone,
    phoneDisplay: phoneDisplay(phone),
    whatsapp: data?.whatsapp?.trim() || phone,
  };
});

/** The accounts the administrator saved in /admin, published as schema.org sameAs. */
export const DEFAULT_SITE_SOCIALS: SocialLinks = {
  facebook: "https://www.facebook.com/share/1Fgf7RJRbX/",
  instagram: "https://www.instagram.com/kigalicarstrade",
  tiktok: "https://vm.tiktok.com/ZS95FB3uwq3WW-QxtXC/",
  x: "https://x.com/kigalicarstrader",
  telegram: "https://t.me/+250732852094",
};

/** Only a real http(s) address is kept, so a typo never reaches JSON-LD. */
function socialUrl(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : "";
  } catch {
    return "";
  }
}

export const fetchSiteSocials = cache(async (): Promise<SocialLinks> => {
  const data = await apiGet<{ socials?: Partial<SocialLinks> }>("/site/settings");
  const saved = data?.socials;
  const socials = {
    facebook: socialUrl(saved?.facebook) || DEFAULT_SITE_SOCIALS.facebook,
    instagram: socialUrl(saved?.instagram) || DEFAULT_SITE_SOCIALS.instagram,
    tiktok: socialUrl(saved?.tiktok) || DEFAULT_SITE_SOCIALS.tiktok,
    x: socialUrl(saved?.x) || DEFAULT_SITE_SOCIALS.x,
    telegram: socialUrl(saved?.telegram) || DEFAULT_SITE_SOCIALS.telegram,
  };
  return socials;
});

export async function fetchAllVehicles(pageSize = 500): Promise<Vehicle[]> {
  const data = await apiGet<Vehicle[]>(`/vehicles?pageSize=${pageSize}&sort=newest`);
  return Array.isArray(data) ? data.filter((v) => v?.id) : [];
}

export type VehicleLookup =
  | { missing: true; vehicle: null; seller: null; rating: null }
  | ({
      missing: false;
      vehicle: Vehicle;
      seller?: PublicUser;
      rating?: RatingSummary;
    });

export const getVehicle = cache(async (id: string): Promise<VehicleLookup | null> => {
  const state = await apiGetDetailed<{
    vehicle: Vehicle;
    seller?: PublicUser;
    rating?: RatingSummary;
  }>(`/vehicles/${encodeURIComponent(id)}`);
  if (state.status === "missing") {
    return { missing: true, vehicle: null, seller: null, rating: null };
  }
  const data = state.data;
  return data?.vehicle ? { ...data, missing: false } : null;
});

export const getSeller = cache(async (id: string): Promise<PublicUser | null> => {
  return apiGet<PublicUser>(`/users/${encodeURIComponent(id)}`);
});

/**
 * Serialises structured data for a `<script type="application/ld+json">` tag.
 *
 * `<`, `>` and `&` are escaped because the browser's HTML parser ends a script
 * element at `</script>`: a listing description or a seller name containing that
 * sequence would otherwise close the tag and let the rest run as markup. The
 * two line separators are escaped as well, since they end a script line in some
 * engines. The escaping is invisible to JSON parsers and to search crawlers.
 */
export function jsonLdString(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function jsonLdScript(data: Record<string, unknown> | null) {
  if (!data) return null;
  return { __html: jsonLdString(data) };
}
