import type { Vehicle } from "./types";

/**
 * "More options" preferences for the home feed. Kept on this device only:
 * the feed algorithm reads them back to hide or deprioritise cars.
 */

const KEY = "kct.car-actions";
const SELLERS_KEY = "kct.seller-names";
const LIMIT = 200;

export const CAR_ACTIONS_EVENT = "kct:car-actions";

export interface CarActions {
  /** "Make model" signatures the buyer asked to see less of. */
  lessLike: string[];
  /** Topic keys (make, model, fuel, body, condition, location) muted in the feed. */
  mutedTopics: string[];
  /** Prices the buyer said they would pay, per car. */
  priceInterest: { vehicleId: string; priceRwf: number; createdAt: string }[];
  favoriteSellers: string[];
  saved: string[];
  reported: string[];
  feedback: { vehicleId: string; body: string; createdAt: string }[];
}

export interface CarTopic {
  key: string;
  label: string;
}

const EMPTY: CarActions = {
  lessLike: [],
  mutedTopics: [],
  priceInterest: [],
  favoriteSellers: [],
  saved: [],
  reported: [],
  feedback: [],
};

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((row): row is string => typeof row === "string").slice(-LIMIT) : [];
}

export function readCarActions(): CarActions {
  if (typeof window === "undefined") return EMPTY;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<CarActions> | null;
    if (!parsed) return EMPTY;
    return {
      lessLike: strings(parsed.lessLike),
      mutedTopics: strings(parsed.mutedTopics),
      priceInterest: Array.isArray(parsed.priceInterest)
        ? parsed.priceInterest
            .filter((row) => row?.vehicleId && typeof row.priceRwf === "number" && row.priceRwf > 0)
            .slice(-LIMIT)
        : [],
      favoriteSellers: strings(parsed.favoriteSellers),
      saved: strings(parsed.saved),
      reported: strings(parsed.reported),
      feedback: Array.isArray(parsed.feedback)
        ? parsed.feedback.filter((row) => row?.vehicleId && row?.body).slice(-LIMIT)
        : [],
    };
  } catch {
    return EMPTY;
  }
}

export function updateCarActions(update: (current: CarActions) => CarActions): CarActions {
  const next = update(readCarActions());
  if (typeof window === "undefined") return next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage may be unavailable; the sheet still reflects this session */
  }
  window.dispatchEvent(new Event(CAR_ACTIONS_EVENT));
  return next;
}

/** Adds the value, or removes it when it is already selected. */
export function toggleValue(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((row) => row !== value) : [...list, value].slice(-LIMIT);
}

/** The model signature "make model" shared by similar listings. */
export function carSignature(car: Vehicle): string {
  return `${car.make} ${car.model}`.trim();
}

export function carTopics(car: Vehicle): CarTopic[] {
  const topics: CarTopic[] = [{ key: `make:${car.make}`, label: car.make }];
  if (car.model) topics.push({ key: `model:${carSignature(car)}`, label: carSignature(car) });
  if (car.fuel) topics.push({ key: `fuel:${car.fuel}`, label: car.fuel });
  if (car.bodyType) topics.push({ key: `body:${car.bodyType}`, label: car.bodyType });
  if (car.condition) topics.push({ key: `condition:${car.condition}`, label: car.condition });
  if (car.location) topics.push({ key: `location:${car.location}`, label: car.location });
  return topics;
}

/**
 * Applies the saved preferences to the home feed: muted topics disappear and
 * cars the buyer wants to see less of move to the end.
 */
export function applyCarPreferences(cars: Vehicle[]): Vehicle[] {
  const actions = readCarActions();
  const muted = new Set(actions.mutedTopics);
  const less = new Set(actions.lessLike);

  return cars
    .filter((car) => !carTopics(car).some((topic) => muted.has(topic.key)))
    .map((car, index) => ({ car, index }))
    .sort((a, b) => {
      const left = less.has(carSignature(a.car)) ? 1 : 0;
      const right = less.has(carSignature(b.car)) ? 1 : 0;
      return left - right || a.index - b.index;
    })
    .map(({ car }) => car);
}

export function cachedSellerName(id: string): string {
  if (typeof window === "undefined") return "";
  try {
    const map = JSON.parse(window.localStorage.getItem(SELLERS_KEY) ?? "{}") as Record<string, string>;
    return typeof map[id] === "string" ? map[id] : "";
  } catch {
    return "";
  }
}

export function rememberSellerName(id: string, name: string) {
  if (typeof window === "undefined") return;
  try {
    const map = JSON.parse(window.localStorage.getItem(SELLERS_KEY) ?? "{}") as Record<string, string>;
    map[id] = name;
    window.localStorage.setItem(SELLERS_KEY, JSON.stringify(map));
  } catch {
    /* the sheet falls back to the generic seller label */
  }
}
