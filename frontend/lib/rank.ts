import { carTopics, readCarActions, type CarActions } from "./car-actions";
import { isTrained, loadModel, predict, type RecModel } from "./recommender";
import { matchesTaste, tasteTier, type Taste } from "./taste";
import type { Vehicle } from "./types";

/**
 * The recommendation engine for the first-visit answers.
 *
 * No car is filtered out here: every listing is scored, then the cars that
 * match what the buyer asked for lead, followed by the near misses. A score
 * combines four things a good salesperson would weigh:
 *
 *  1. what the buyer said they like   — condition, fuel;
 *  2. what they can afford            — distance from the price they aim at,
 *                                       measured on a log scale so 6M is near
 *                                       8M and 60M is far, without a hard wall;
 *  3. what they have shown they like  — the on-device topic weights and the
 *                                       trained model fed by their taps
 *                                       (views, saves, mutes, reports);
 *  4. what is worth liking            — real interest (views, favourites),
 *                                       freshness and promoted listings.
 *
 * A final pass spaces makes and models apart so the top of the list never
 * reads like the same car six times.
 */

/** How quickly the price curve flattens for each league, in RWF. */
const VALUE_SCALE = 18_000_000;
const PREMIUM_SCALE = 35_000_000;

export interface RankSignals {
  actions: CarActions;
  model: RecModel;
  trained: boolean;
}

/** Reads the buyer's stored signals once per ranking pass. */
function readSignals(): RankSignals {
  const model = loadModel();
  return { actions: readCarActions(), model, trained: isTrained(model) };
}

function yearsOld(year: number): number {
  return Math.max(0, new Date().getFullYear() - year);
}

function daysOnSite(car: Vehicle): number {
  if (!car.createdAt) return 30;
  const days = (Date.now() - Date.parse(car.createdAt)) / 86_400_000;
  return Number.isFinite(days) ? Math.max(0, days) : 30;
}

/** Scores one car for one buyer. Higher is better; no car is excluded. */
export function scoreVehicle(car: Vehicle, taste: Taste, signals: RankSignals): number {
  let score = 0;

  // 1. What they said they like. New/used outranks fuel: a buyer who asked
  //    for a new car sees new cars before used ones even when the fuel fits.
  if (car.condition === taste.condition) score += 4.5;
  const fuel = (car.fuel ?? "").toLowerCase();
  if (taste.fuels.length) {
    if (taste.fuels.some((choice) => choice.toLowerCase() === fuel)) score += 2.6;
    else score -= 0.3;
  }

  // 2. What they can afford. The price they aim at comes from the price
  //    direction they chose: cheapest-first means a value buyer, highest-first
  //    a premium one, no preference leaves both open.
  const tier = tasteTier(taste);
  const price = Math.max(car.priceRwf, 1);
  if (tier === "balanced") {
    score += 0.6;
  } else if (tier === "premium") {
    // A rich buyer: dearer is better, but 80M and 100M are closer than 25M and
    // 45M, so the curve saturates instead of rewarding price without limit.
    score += 2.2 * (1 - Math.exp(-price / PREMIUM_SCALE));
    const age = yearsOld(car.year);
    score += Math.max(0, 1 - age / 8) * 0.8;
    if (fuel === "electric") score += 0.35;
    else if (fuel === "hybrid") score += 0.2;
  } else {
    // A value buyer: the cheaper the better, with the last few million mattering
    // less than the first ones so the top is not one long price ladder.
    score += 2.2 * Math.exp(-price / VALUE_SCALE);
    const age = yearsOld(car.year);
    score += Math.max(0, 1 - age / 12) * 0.25;
  }

  // 3. What they have shown they like while browsing this site.
  for (const topic of carTopics(car)) {
    const weight = signals.actions.weights[topic.key] ?? 0;
    score += Math.max(-1.5, Math.min(1.5, weight / 6));
  }
  if (signals.trained) score += predict(signals.model, car) * 1.2;
  if (signals.actions.lessLike.includes(`${car.make} ${car.model}`.trim())) score -= 4;
  if (signals.actions.reported.includes(car.id)) score -= 8;

  // 4. What is worth liking: genuine interest and fresh listings.
  const views = car.views ?? 0;
  score += Math.min(Math.log10(views + 1) / 3, 1) * 0.7;
  score += Math.min(car.favoritesCount ?? 0, 10) * 0.05;
  score += Math.exp(-daysOnSite(car) / 45) * 0.9;
  if (car.featured) score += 0.35;

  return score;
}

const byScore = (a: { value: number; index: number }, b: { value: number; index: number }) =>
  b.value - a.value || a.index - b.index;

/**
 * Spaces repeated makes apart (never three of the same make in a row) by
 * swapping the next different make forward. Only order changes, never content.
 */
function diversify(cars: Vehicle[]): Vehicle[] {
  if (cars.length < 3) return cars;
  const pool = [...cars];
  const out: Vehicle[] = [];
  let lastMake = "";
  let run = 0;
  while (pool.length) {
    let pick = 0;
    if (run >= 2) {
      const alternative = pool.findIndex((car) => car.make !== lastMake);
      if (alternative > 0) pick = alternative;
    }
    const [car] = pool.splice(pick, 1);
    run = car.make === lastMake ? run + 1 : 1;
    lastMake = car.make;
    out.push(car);
  }
  return out;
}

/**
 * The recommended order for one batch or a whole loaded list: exact matches
 * first, near misses after, each by score, with repeated makes spread out.
 */
export function recommendVehicles(cars: Vehicle[], taste: Taste): Vehicle[] {
  const signals = readSignals();
  const scored = cars.map((car, index) => ({ car, index, value: scoreVehicle(car, taste, signals) }));

  const chosen = scored.filter((row) => matchesTaste(row.car, taste)).sort(byScore);
  const nearMisses = scored.filter((row) => !matchesTaste(row.car, taste)).sort(byScore);

  return diversify([...chosen, ...nearMisses].map((row) => row.car));
}

/**
 * The recommended order for a list that has already been partly read.
 *
 * Feeds load one batch at a time; ranking only the arriving batch lets a great
 * car on a later page sit below weaker cars from the first. Ranking the whole
 * loaded list fixes that, but moving cards the buyer has already scrolled past
 * would be worse than a slightly wrong order, so those keep their exact places
 * and the unseen cars fill the rest in recommended order.
 */
export function rankKeepingSeen(cars: Vehicle[], taste: Taste, seen: ReadonlySet<string>): Vehicle[] {
  if (!seen.size) return recommendVehicles(cars, taste);
  const slots: (Vehicle | undefined)[] = cars.map((car) => (seen.has(car.id) ? car : undefined));
  const ranked = recommendVehicles(
    cars.filter((car) => !seen.has(car.id)),
    taste,
  );
  return slots.map((car) => car ?? ranked.shift()!) as Vehicle[];
}
