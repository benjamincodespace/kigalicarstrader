"use client";

import { readCarActions, type CarActions } from "./car-actions";
import { ageBucket, loadModel, priceBucket, type RecEvent } from "./recommender";
import type { Vehicle } from "./types";

/**
 * What this buyer has shown they want, kept on this device.
 *
 * The ranking model (./recommender) learns one probability per listing. This
 * file builds the second half of a real recommender: a user profile.
 *
 *  1. Topic affinity — how much the buyer likes each make, model, fuel, body,
 *     price band and so on — summed from every signal they produced, with
 *     older likes counting half after three weeks (their taste moves).
 *  2. A price target measured from the cars they actually opened, not only
 *     from the answer they gave once.
 *  3. Impressions — cars that were put in front of them repeatedly without a
 *     tap. Big feeds treat "shown and ignored" as a negative; without it the
 *     same few listings keep winning and the feed feels wrong.
 */

const IMPRESSIONS_KEY = "kct:impressions:v1";
const MAX_IMPRESSIONS = 500;
/** A like three weeks old counts half as much. */
const HALF_LIFE_DAYS = 21;
/** Signals below this weight are noise (a single hover-level event). */
const MIN_SIGNAL = 0.1;

export interface InterestProfile {
  /** topic key (make:Toyota, fuel:Diesel, price:5to10m…) → affinity. */
  topics: Record<string, number>;
  /** log10(RWF) of the cars they engaged with, or null before any signal. */
  priceCenter: number | null;
  /** log10 spread of that price target, wider in the cold start. */
  priceSpread: number;
  /** How many behavioural signals fed the profile. */
  signals: number;
}

export interface Impression {
  n: number;
  at: string;
}

export function emptyProfile(): InterestProfile {
  return { topics: {}, priceCenter: null, priceSpread: 0.22, signals: 0 };
}

function decay(at: string): number {
  const parsed = Date.parse(at);
  if (!Number.isFinite(parsed)) return 1;
  const days = Math.max(0, (Date.now() - parsed) / 86_400_000);
  return Math.pow(0.5, days / HALF_LIFE_DAYS);
}

/** 1 = liked, -1 = rejected, 0 = neutral (e.g. "right car, wrong price"). */
function polarity(label: number): number {
  if (label >= 0.7) return 1;
  if (label <= 0.15) return -1;
  return 0;
}

/** The explicit mutes use different keys than the model features. */
const ACTION_KEYS: Record<string, string> = {
  make: "make:",
  model: "model:",
  fuel: "fuel:",
  body: "body:",
  condition: "cond:",
  location: "loc:",
};

function actionTopic(topic: string): string | null {
  const at = topic.indexOf(":");
  if (at < 0) return null;
  const prefix = ACTION_KEYS[topic.slice(0, at)];
  return prefix ? `${prefix}${topic.slice(at + 1)}` : null;
}

/**
 * Pure builder so the profile can be tested without a browser. `events` are
 * the ranking model's stored signals, `actions` the "see less" choices.
 */
export function buildProfile(events: RecEvent[], actions: CarActions): InterestProfile {
  const topics: Record<string, number> = {};
  const prices: { log: number; weight: number }[] = [];
  let signals = 0;

  for (const event of events) {
    const sign = polarity(event.label);
    const weight = Math.min(event.weight, 4) * decay(event.at);
    if (weight < MIN_SIGNAL) continue;
    if (sign === 0) continue;
    signals += 1;
    for (const [key, value] of Object.entries(event.features)) {
      if (!value || key === "bias" || key.startsWith("num:")) continue;
      topics[key] = (topics[key] ?? 0) + sign * weight * Math.min(value, 3);
    }
    if (sign > 0) {
      const logPrice = event.features["num:logPrice"];
      if (typeof logPrice === "number" && logPrice > 0) {
        // num:logPrice is log10(RWF) / 7, so undo the scale.
        prices.push({ log: logPrice * 7, weight });
      }
    }
  }

  // Explicit choices outrank inferred ones: a mute is a decision.
  for (const topic of actions.mutedTopics) {
    const key = actionTopic(topic);
    if (key) topics[key] = (topics[key] ?? 0) - 6;
    signals += 1;
  }
  for (const signature of actions.lessLike) {
    topics[`model:${signature}`] = (topics[`model:${signature}`] ?? 0) - 5;
    signals += 1;
  }

  let priceCenter: number | null = null;
  let priceSpread = 0.22;
  const totalWeight = prices.reduce((sum, row) => sum + row.weight, 0);
  if (prices.length >= 2 && totalWeight > 0) {
    priceCenter = prices.reduce((sum, row) => sum + row.log * row.weight, 0) / totalWeight;
    const variance =
      prices.reduce((sum, row) => sum + row.weight * Math.pow(row.log - priceCenter!, 2), 0) / totalWeight;
    // Clip: a tight target is confident, a loose one is not an accident.
    priceSpread = Math.min(0.45, Math.max(0.12, Math.sqrt(variance) + 0.08));
  }

  return { topics, priceCenter, priceSpread, signals };
}

/** The profile for this device right now. */
export function interestProfile(): InterestProfile {
  if (typeof window === "undefined") return emptyProfile();
  try {
    return buildProfile(loadModel().events, readCarActions());
  } catch {
    return emptyProfile();
  }
}

/** Keys a listing is matched on, and how much each should count. */
function affinityKeys(car: Vehicle): { key: string; weight: number }[] {
  const keys: { key: string; weight: number }[] = [
    { key: `model:${`${car.make} ${car.model}`.trim()}`, weight: 1.3 },
    { key: `make:${car.make}`, weight: 1 },
    { key: `price:${priceBucket(car.priceRwf)}`, weight: 0.6 },
    { key: `year:${ageBucket(car.year)}`, weight: 0.4 },
    { key: `cond:${car.condition}`, weight: 0.3 },
  ];
  if (car.fuel) keys.push({ key: `fuel:${car.fuel}`, weight: 0.9 });
  if (car.bodyType) keys.push({ key: `body:${car.bodyType}`, weight: 0.6 });
  if (car.transmission) keys.push({ key: `trans:${car.transmission}`, weight: 0.35 });
  if (car.location) keys.push({ key: `loc:${car.location}`, weight: 0.3 });
  if (car.color) keys.push({ key: `color:${car.color}`, weight: 0.25 });
  return keys;
}

/**
 * -1..1: how well the listing fits the buyer's built-up taste. A missing topic
 * still counts in the denominator, so a car we know nothing about sits at 0
 * instead of winning on one lucky feature.
 */
export function affinity(car: Vehicle, profile: InterestProfile): number {
  if (!profile.signals) return 0;
  let liked = 0;
  let total = 0;
  for (const { key, weight } of affinityKeys(car)) {
    total += weight;
    const value = profile.topics[key];
    if (value) liked += weight * Math.tanh(value / 4);
  }
  return total ? liked / total : 0;
}

/**
 * 0..1 fit for the price, centred on what they actually opened. Null when
 * there is no behavioural price yet, so the caller falls back to the answer.
 */
export function priceFit(priceRwf: number, profile: InterestProfile): number | null {
  if (profile.priceCenter === null) return null;
  const log = Math.log10(Math.max(priceRwf, 1));
  const z = (log - profile.priceCenter) / Math.max(profile.priceSpread, 0.12);
  return Math.exp(-0.5 * z * z);
}

// ---------------------------------------------------------------- impressions

function readImpressions(): Record<string, Impression> {
  if (typeof window === "undefined") return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(IMPRESSIONS_KEY) ?? "null") as Record<string, Impression> | null;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, Impression> = {};
    for (const [id, row] of Object.entries(parsed)) {
      if (!id || !row || typeof row.n !== "number" || !Number.isFinite(row.n)) continue;
      out[id] = { n: Math.max(0, row.n), at: typeof row.at === "string" ? row.at : "" };
    }
    return out;
  } catch {
    return {};
  }
}

function writeImpressions(map: Record<string, Impression>) {
  if (typeof window === "undefined") return;
  try {
    const rows = Object.entries(map).sort((a, b) => b[1].n - a[1].n).slice(0, MAX_IMPRESSIONS);
    window.localStorage.setItem(IMPRESSIONS_KEY, JSON.stringify(Object.fromEntries(rows)));
  } catch {
    /* storage full or private mode: the ranking simply has no exposure prior */
  }
}

/** Counts a listing as "put in front of the buyer". Called once per session. */
export function recordImpressions(ids: string[]) {
  if (typeof window === "undefined" || !ids.length) return;
  const map = readImpressions();
  const at = new Date().toISOString();
  for (const id of ids) {
    const row = map[id];
    map[id] = { n: Math.min((row?.n ?? 0) + 1, 20), at };
  }
  writeImpressions(map);
}

/** A tap proves the impression worked: stop holding it against the listing. */
export function recordClick(id: string) {
  if (typeof window === "undefined") return;
  const map = readImpressions();
  if (!(id in map)) return;
  delete map[id];
  writeImpressions(map);
}

/**
 * 0..~1: how often this listing was shown without a tap. Shown once is nearly
 * free; ignored five times is a real signal that it is not what they want.
 */
export function impressionPenalty(id: string): number {
  const row = readImpressions()[id];
  if (!row) return 0;
  return Math.min(row.n, 5) * 0.14;
}
