import { carTopics, readCarActions, type CarActions } from "./car-actions";
import { isTrained, loadModel, predict, priceBucket, type RecModel } from "./recommender";
import { affinity, impressionPenalty, interestProfile, priceFit, type InterestProfile } from "./profile";
import { matchesTaste, tasteTier, type Taste } from "./taste";
import type { Vehicle } from "./types";

/**
 * The recommendation engine.
 *
 * It works the way a large feed does, on a much smaller budget: two opinion
 * sources are blended and the result is diversified before it is shown.
 *
 *  1. What the buyer said once — new/used, fuels, the price direction. This is
 *     the cold-start prior: strong at first and still applied later, because
 *     an explicit answer should never be silently ignored.
 *  2. What the buyer keeps doing — the on-device logistic model
 *     (./recommender) and the recency-weighted interest profile
 *     (./profile): which makes, models, fuels, bodies and price bands they
 *     open, save, contact about, mute or reject. Both are averaged so one
 *     noisy click cannot swing the list.
 *  3. Price — where the buyer actually clicked, learned from their behaviour,
 *     and the answer's league until there is enough of it.
 *  4. Quality and freshness — a Bayesian-smoothed save rate beats raw views,
 *     so a listing with 4 saves out of 40 views outranks one with 900 views
 *     and 6 saves.
 *  5. Exposure — a car shown repeatedly without a tap sinks, so the same few
 *     listings cannot occupy the top forever.
 *
 * A final pass spaces makes, models and price bands apart, so the top of the
 * list does not read like the same car six times.
 */

/** How quickly the price curve flattens for each league, in RWF. */
const VALUE_SCALE = 18_000_000;
const PREMIUM_SCALE = 35_000_000;

export interface RankSignals {
  actions: CarActions;
  model: RecModel;
  trained: boolean;
  /** Built from this device's behaviour; absent means a cold start. */
  profile?: InterestProfile;
}

/** Reads the buyer's stored signals once per ranking pass. */
function readSignals(): RankSignals {
  const model = loadModel();
  return { actions: readCarActions(), model, trained: isTrained(model), profile: interestProfile() };
}

function daysOnSite(car: Vehicle): number {
  if (!car.createdAt) return 30;
  const days = (Date.now() - Date.parse(car.createdAt)) / 86_400_000;
  return Number.isFinite(days) ? Math.max(0, days) : 30;
}

/** 0..1 for the price, from the answer's league. Neutral when no preference. */
function leagueFit(priceRwf: number, taste: Taste): number {
  const price = Math.max(priceRwf, 1);
  const tier = tasteTier(taste);
  if (tier === "premium") return 1 - Math.exp(-price / PREMIUM_SCALE);
  if (tier === "value") return Math.exp(-price / VALUE_SCALE);
  return 0.5;
}

/**
 * 0..1 for how good the listing looks to everyone: reach, saves, and a
 * smoothed save rate so a popular listing and a well-loved niche one both get
 * credit without either winning on a fluke.
 */
function quality(car: Vehicle): number {
  const views = Math.max(car.views ?? 0, 0);
  const saves = Math.max(car.favoritesCount ?? 0, 0);
  const reach = Math.min(Math.log10(views + 1) / 3, 1);
  const saved = Math.min(saves, 10) / 10;
  const rate = Math.min(1, ((saves + 0.5) / (views + 20)) * 25);
  return 0.5 * reach + 0.2 * saved + 0.3 * rate;
}

/** Scores one car for one buyer. Higher is better; no car is excluded. */
export function scoreVehicle(car: Vehicle, taste: Taste, signals: RankSignals): number {
  let score = 0;

  // 1. What they said they want. New/used outranks fuel: a buyer who asked
  //    for a new car sees new cars before used ones even when the fuel fits.
  //    New/used is the harder answer, so it outweighs the fuel: a buyer asked
  //    for new cars should not see a used one lead because its fuel fits.
  if (car.condition === taste.condition) score += 3.6;
  const fuel = (car.fuel ?? "").toLowerCase();
  if (taste.fuels.length) {
    if (taste.fuels.some((choice) => choice.toLowerCase() === fuel)) score += 2;
    else score -= 0.8;
  }

  // 2. What they have shown they want: the recency-weighted topic profile and
  //    the trained model, each capped so neither can run away with the list.
  if (signals.profile) {
    score += 2.4 * affinity(car, signals.profile);
    score -= impressionPenalty(car.id);
  }
  if (signals.trained) score += 1.6 * predict(signals.model, car);

  // 3. Price: the target learned from the cars they opened, falling back to the
  //    league from their answer until there is enough behaviour to learn from.
  const learnedPrice = signals.profile ? priceFit(car.priceRwf, signals.profile) : null;
  score += 2.4 * (learnedPrice ?? leagueFit(car.priceRwf, taste));

  // 4. What is worth liking: genuine interest, freshness and promotion.
  score += quality(car) * 0.9;
  score += Math.exp(-daysOnSite(car) / 45) * 0.6;
  if (car.featured) score += 0.15;

  // 5. What they explicitly do not want.
  const signature = `${car.make} ${car.model}`.trim();
  if (signals.actions.lessLike.includes(signature)) score -= 4;
  if (signals.actions.reported.includes(car.id)) score -= 8;
  const muted = new Set(signals.actions.mutedTopics);
  if (muted.size && carTopics(car).some((topic) => muted.has(topic.key))) score -= 3;

  return score;
}

const byScore = (a: { value: number; index: number }, b: { value: number; index: number }) =>
  b.value - a.value || a.index - b.index;

/** How much a repeat of the same make/model/price band costs the next pick. */
const MAKE_PENALTY = 0.5;
const MODEL_PENALTY = 0.7;
const BAND_PENALTY = 0.12;

/**
 * Greedy diversity pass: each next slot takes the best car left after a
 * penalty for repeating a make, a model or a price band. Only order changes,
 * never content — and no car is removed.
 */
function diversify(rows: { car: Vehicle; value: number }[]): Vehicle[] {
  if (rows.length < 3) return rows.map((row) => row.car);
  const pool = [...rows];
  const out: Vehicle[] = [];
  const makes = new Map<string, number>();
  const models = new Map<string, number>();
  const bands = new Map<string, number>();

  while (pool.length) {
    let best = 0;
    let bestValue = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const car = pool[i].car;
      const model = `${car.make} ${car.model}`.trim();
      const band = priceBucket(car.priceRwf);
      const repeats =
        (makes.get(car.make) ?? 0) * MAKE_PENALTY +
        (models.get(model) ?? 0) * MODEL_PENALTY +
        (bands.get(band) ?? 0) * BAND_PENALTY;
      const value = pool[i].value - repeats;
      if (value > bestValue) {
        bestValue = value;
        best = i;
      }
    }
    const [row] = pool.splice(best, 1);
    const model = `${row.car.make} ${row.car.model}`.trim();
    makes.set(row.car.make, (makes.get(row.car.make) ?? 0) + 1);
    models.set(model, (models.get(model) ?? 0) + 1);
    const band = priceBucket(row.car.priceRwf);
    bands.set(band, (bands.get(band) ?? 0) + 1);
    out.push(row.car);
  }
  return out;
}

/**
 * The recommended order for a batch or a whole loaded list: exact matches
 * first (best fit first), near misses after, each group diversified.
 */
export function recommendVehicles(cars: Vehicle[], taste: Taste): Vehicle[] {
  const signals = readSignals();
  const scored = cars.map((car, index) => ({ car, index, value: scoreVehicle(car, taste, signals) }));
  // One score covers both the answer and the behaviour, so the list is ordered
  // by it directly: an exact match still leads on weight, and a near miss that
  // fits everything else can outrank a match that does not (which is what a
  // feed does). Diversity is applied once over the result.
  return diversify(scored.sort(byScore));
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
