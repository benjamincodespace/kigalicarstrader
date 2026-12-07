import type { MessageKey } from "./i18n";
import type { Vehicle } from "./types";

/**
 * The buyer's first-visit answers: new or used, which fuels, and how the
 * price should be ordered.
 *
 * Everything is kept on this device (localStorage) — no account is needed —
 * and the feed uses it to filter and order cars before anything else, so the
 * cars the buyer chose always come first.
 */

export type TasteCondition = "new" | "used";
export type TasteOrder = "price_asc" | "price_desc" | "any";

export interface Taste {
  version: 1;
  condition: TasteCondition;
  /** Chosen fuels; empty means "any fuel". */
  fuels: string[];
  /** How the price is ordered for this buyer. */
  order: TasteOrder;
  at: string;
}

export const TASTE_KEY = "kct:taste:v1";
const SKIP_KEY = "kct:taste-skipped:v1";
/** Dispatched after the answers change, so open feeds re-rank. */
export const TASTE_EVENT = "kct:taste";
/** Asks the wizard (mounted once in the layout) to open again. */
export const TASTE_OPEN_EVENT = "kct:taste-open";

/** Electric leads: it is the first choice most buyers look for. */
export const FUEL_CHOICES = ["Electric", "Hybrid", "Diesel", "Petrol"] as const;

const ORDERS: TasteOrder[] = ["price_asc", "price_desc", "any"];

export function loadTaste(): Taste | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(TASTE_KEY) ?? "null") as Partial<Taste> | null;
    if (!parsed || parsed.version !== 1) return null;
    if (parsed.condition !== "new" && parsed.condition !== "used") return null;
    const order = ORDERS.includes(parsed.order as TasteOrder) ? (parsed.order as TasteOrder) : "any";
    const fuels = Array.isArray(parsed.fuels)
      ? parsed.fuels.filter((fuel): fuel is string => typeof fuel === "string").slice(0, 8)
      : [];
    return {
      version: 1,
      condition: parsed.condition,
      fuels,
      order,
      at: typeof parsed.at === "string" ? parsed.at : "",
    };
  } catch {
    return null;
  }
}

/** True once the buyer answered or dismissed the wizard, so it opens once. */
export function hasAnsweredTaste(): boolean {
  if (typeof window === "undefined") return true;
  if (loadTaste()) return true;
  try {
    return window.localStorage.getItem(SKIP_KEY) === "1";
  } catch {
    return true;
  }
}

function announce() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(TASTE_EVENT));
}

export function saveTaste(input: { condition: TasteCondition; fuels: string[]; order: TasteOrder }): Taste {
  const taste: Taste = {
    version: 1,
    condition: input.condition,
    fuels: input.fuels.slice(0, 8),
    order: input.order,
    at: new Date().toISOString(),
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(TASTE_KEY, JSON.stringify(taste));
      window.localStorage.removeItem(SKIP_KEY);
    } catch {
      /* private mode: the answers still apply for this visit */
    }
  }
  announce();
  return taste;
}

/** The buyer closed the wizard without answering: do not ask again. */
export function skipTaste() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SKIP_KEY, "1");
  } catch {
    /* nothing to remember */
  }
  // Lets the install offer (which waits for this sheet) know it can appear.
  announce();
}

export function clearTaste() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(TASTE_KEY);
    window.localStorage.removeItem(SKIP_KEY);
  } catch {
    /* nothing to clear */
  }
  announce();
}

export function openTasteChooser() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(TASTE_OPEN_EVENT));
}

/** The API query that shows the buyer's chosen cars, in the chosen order. */
/**
 * The spending league the answers put the buyer in. The site recommends cars
 * inside that league: a buyer who wants the highest prices first is treated as
 * a premium (rich) buyer and shown premium cars, a buyer who wants the lowest
 * prices first is treated as value-minded and shown affordable cars.
 */
export type TasteTier = "value" | "balanced" | "premium";

/** RWF bounds that define each league. Balanced sees every price. */
export const TIER_BAND: Record<TasteTier, { minPrice?: number; maxPrice?: number }> = {
  value: { maxPrice: 20_000_000 },
  balanced: {},
  premium: { minPrice: 25_000_000 },
};

export function tasteTier(taste: Taste): TasteTier {
  if (taste.order === "price_asc") return "value";
  if (taste.order === "price_desc") return "premium";
  return "balanced";
}

export function tasteQuery(taste: Taste): Record<string, string> {
  const query: Record<string, string> = {
    condition: taste.condition,
    sort: taste.order === "any" ? "newest" : taste.order,
    recommended: "1",
  };
  if (taste.fuels.length) query.fuel = taste.fuels.join(",");
  const band = TIER_BAND[tasteTier(taste)];
  if (band.minPrice) query.minPrice = String(band.minPrice);
  if (band.maxPrice) query.maxPrice = String(band.maxPrice);
  return query;
}

export function matchesTaste(car: Vehicle, taste: Taste): boolean {
  if (car.condition !== taste.condition) return false;
  if (!taste.fuels.length) return true;
  const fuel = (car.fuel ?? "").toLowerCase();
  return taste.fuels.some((choice) => choice.toLowerCase() === fuel);
}

/**
 * How well a car fits the answers. The price direction is the buyer's own
 * preference: cheapest-first looks for value, highest-first for premium cars,
 * and "any" leaves both open.
 */
export function tasteAffinity(car: Vehicle, taste: Taste): number {
  let score = 0;
  if (car.condition === taste.condition) score += 2.4;

  const fuel = (car.fuel ?? "").toLowerCase();
  if (taste.fuels.length) {
    if (taste.fuels.some((choice) => choice.toLowerCase() === fuel)) score += 2.2;
  } else {
    score += 0.2;
  }

  const tier = tasteTier(taste);
  const millions = Math.max(0, car.priceRwf) / 1_000_000;
  const age = Math.max(0, new Date().getFullYear() - car.year);
  if (tier === "premium") {
    // Rich buyer: only the premium league counts, then dearer, newer cars win,
    // with electric above the rest.
    score += Math.min(millions / 25, 1) * 2;
    score += Math.min(millions / 90, 1) * 0.9;
    score += Math.max(0, 1 - age / 8) * 0.7;
    if (fuel === "electric") score += 0.5;
    else if (fuel === "hybrid") score += 0.3;
  } else if (tier === "value") {
    // Value-minded buyer: an affordable car always beats an expensive one, and
    // even inside the league the cheapest leads.
    score += Math.max(0, 1 - millions / 20) * 2;
    score += Math.max(0, 1 - age / 12) * 0.2;
  } else {
    score += 0.5;
  }

  if (car.featured) score += 0.2;
  return score;
}

/**
 * Splits a batch into the cars the buyer chose and the rest, each already in
 * the right order: the chosen ones by the chosen price direction, the rest by
 * how near they come to the answers.
 */
export function rankForTaste(cars: Vehicle[], taste: Taste): { matches: Vehicle[]; others: Vehicle[] } {
  const matches: Vehicle[] = [];
  const others: Vehicle[] = [];
  for (const car of cars) {
    if (matchesTaste(car, taste)) matches.push(car);
    else others.push(car);
  }
  const byPrice = (a: Vehicle, b: Vehicle) =>
    taste.order === "price_desc" ? b.priceRwf - a.priceRwf : a.priceRwf - b.priceRwf;
  if (taste.order === "any") {
    matches.sort((a, b) => tasteAffinity(b, taste) - tasteAffinity(a, taste));
  } else {
    matches.sort(byPrice);
  }
  others.sort((a, b) => tasteAffinity(b, taste) - tasteAffinity(a, taste));
  return { matches, others };
}

/** One-line summary for the chip above the feed, e.g. "New, Electric · Lowest price first". */
export function tasteSummary(taste: Taste, translate: (key: MessageKey) => string): string {
  const condition = taste.condition === "new" ? translate("taste.new") : translate("taste.used");
  const fuels = taste.fuels.length ? taste.fuels.join(" · ") : translate("taste.anyFuel");
  const order = taste.order === "price_desc" ? "taste.orderDesc" : taste.order === "price_asc" ? "taste.orderAsc" : "taste.orderAny";
  return `${condition} · ${fuels} · ${translate(order)}`;
}
