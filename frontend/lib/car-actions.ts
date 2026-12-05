import type { Vehicle } from "./types";
import { isTrained, loadModel, predict, rankJitter } from "./recommender";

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
  /** Learned topic weights that rank the home feed. */
  weights: Record<string, number>;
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
  weights: {},
  feedback: [],
};

const WEIGHT_MIN = -20;
const WEIGHT_MAX = 20;

function weights(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object") return {};
  const next: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw !== "number" || !Number.isFinite(raw)) continue;
    next[key] = Math.max(WEIGHT_MIN, Math.min(WEIGHT_MAX, raw));
  }
  return next;
}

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
      weights: weights(parsed.weights),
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

/**
 * Online learning: nudges the weight of every topic on this car (or only the
 * given keys). Saves and favorites push a car's traits up, "see less", mutes,
 * reports and price dislikes push them down.
 */
export function bumpWeights(actions: CarActions, car: Vehicle, delta: number, keys?: string[]): CarActions {
  const next = { ...actions.weights };
  const targets = keys ?? carTopics(car).map((topic) => topic.key);
  for (const key of targets) {
    const value = Math.max(WEIGHT_MIN, Math.min(WEIGHT_MAX, (next[key] ?? 0) + delta));
    if (value === 0) delete next[key];
    else next[key] = value;
  }
  return { ...actions, weights: next };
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
 * The local ranking model. Each car is scored from its learned topic weights,
 * an explicit "see less" penalty, and how near its price is to the prices the
 * buyer said they would pay. Muted topics never reach the ranking at all.
 */
export function applyCarPreferences(cars: Vehicle[]): Vehicle[] {
  const actions = readCarActions();
  const model = loadModel();
  const learned = isTrained(model);
  const muted = new Set(actions.mutedTopics);
  const less = new Set(actions.lessLike);
  const prices = actions.priceInterest.map((row) => row.priceRwf);
  const priceMean = prices.length ? prices.reduce((total, price) => total + price, 0) / prices.length : 0;

  const heuristic = (car: Vehicle) => {
    let value = 0;
    for (const topic of carTopics(car)) value += actions.weights[topic.key] ?? 0;
    return value;
  };

  const score = (car: Vehicle) => {
    // The trained model leads once it has enough signals; the simple topic
    // weights stay as a small ensemble term so early feedback still counts.
    let value = learned ? predict(model, car) * 2.4 + heuristic(car) * 0.2 : heuristic(car);

    if (less.has(carSignature(car))) value -= 3;
    if (priceMean > 0) value -= Math.min(1, Math.abs(car.priceRwf - priceMean) / priceMean) * 2;

    // Cold-start prior: recent listings first, featured slightly up, with a
    // stable jitter so the ordering is not identical on every visit.
    const parsedDays = car.createdAt ? (Date.now() - Date.parse(car.createdAt)) / 86_400_000 : 30;
    const days = Number.isFinite(parsedDays) ? Math.max(0, parsedDays) : 30;
    value += Math.max(0, 1 - days / 90) * 0.6;
    if (car.featured) value += 0.2;
    value += rankJitter(car.id) * 0.15;
    return value;
  };

  const filtered = cars.filter((car) => !carTopics(car).some((topic) => muted.has(topic.key)));
  try {
    return filtered
      .map((car, index) => ({ car, index, value: score(car) }))
      .sort((a, b) => b.value - a.value || a.index - b.index)
      .map(({ car }) => car);
  } catch {
    // A corrupt model or storage value must never break the home feed.
    return filtered;
  }
}

/**
 * Drops the cars whose topics the buyer muted, without reordering the rest.
 * Feeds rank one arriving batch at a time and append it; sorting the whole
 * accumulated list again would move cards under the buyer's scroll position.
 */
export function hideMutedTopics(cars: Vehicle[]): Vehicle[] {
  const muted = new Set(readCarActions().mutedTopics);
  if (!muted.size) return cars;
  return cars.filter((car) => !carTopics(car).some((topic) => muted.has(topic.key)));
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
