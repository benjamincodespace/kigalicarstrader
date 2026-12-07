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
 * The spending league the answers put the buyer in. It never hides a car: it
 * only decides who ranks first, so a buyer who wants the highest prices first
 * is treated as premium (rich) and sees premium cars at the top, while the
 * lowest-price-first buyer sees the affordable cars at the top.
 */
export type TasteTier = "value" | "balanced" | "premium";

export function tasteTier(taste: Taste): TasteTier {
  if (taste.order === "price_asc") return "value";
  if (taste.order === "price_desc") return "premium";
  return "balanced";
}

/** Where the wizard lands: the full catalogue, recommended rather than filtered. */
export const TASTE_LANDING = "/cars?recommended=1";

// Whether the sheet is on screen right now. Other prompts (the install offer)
// check this so two sheets never stack on top of each other.
let sheetOpen = false;

export function setTasteSheetOpen(value: boolean) {
  sheetOpen = value;
}

export function isTasteSheetOpen(): boolean {
  return sheetOpen;
}

export function matchesTaste(car: Vehicle, taste: Taste): boolean {
  if (car.condition !== taste.condition) return false;
  if (!taste.fuels.length) return true;
  const fuel = (car.fuel ?? "").toLowerCase();
  return taste.fuels.some((choice) => choice.toLowerCase() === fuel);
}

/** One-line summary for the chip above the feed, e.g. "New, Electric · Lowest price first". */
export function tasteSummary(taste: Taste, translate: (key: MessageKey) => string): string {
  const condition = taste.condition === "new" ? translate("taste.new") : translate("taste.used");
  const fuels = taste.fuels.length ? taste.fuels.join(" · ") : translate("taste.anyFuel");
  const order = taste.order === "price_desc" ? "taste.orderDesc" : taste.order === "price_asc" ? "taste.orderAsc" : "taste.orderAny";
  return `${condition} · ${fuels} · ${translate(order)}`;
}
