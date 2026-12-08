import type { Vehicle } from "./types";

/**
 * On-device recommender.
 *
 * Contextual logistic regression trained with stochastic gradient descent on
 * the buyer's own signals (views, saves, favorites, "see less", topic mutes,
 * reports, price interest). Nothing leaves the browser: the model weights, the
 * training events and the counters all live in localStorage.
 *
 * It is small enough to retrain in a few milliseconds on every feedback event,
 * and it degrades to a recency/cold-start prior before any signal exists.
 */

const KEY = "kct:rec-model:v1";
const MAX_EVENTS = 400;
const MAX_WEIGHT = 5;
const EPOCHS = 6;
const LEARNING_RATE = 0.09;
const L2 = 0.0008;
/** Below this many events the trained score is too noisy to lead the ranking. */
export const MIN_EVENTS = 4;
/** Re-dispatch so the home feed recomputes as soon as a signal lands. */
const REFRESH_EVENT = "kct:car-actions";

export interface RecEvent {
  id: string;
  features: Record<string, number>;
  /** 0 = not for me, 1 = exactly what I want, 0.35 = interested but not the price. */
  label: number;
  /** How strongly this event should pull the model. */
  weight: number;
  at: string;
}

export interface RecModel {
  version: 1;
  bias: number;
  weights: Record<string, number>;
  events: RecEvent[];
  trainedAt: string;
  steps: number;
}

function emptyModel(): RecModel {
  return { version: 1, bias: 0, weights: {}, events: [], trainedAt: "", steps: 0 };
}

function sigmoid(z: number): number {
  if (z >= 0) return 1 / (1 + Math.exp(-z));
  const e = Math.exp(z);
  return e / (1 + e);
}

export function priceBucket(priceRwf: number): string {
  const millions = priceRwf / 1_000_000;
  if (millions < 5) return "under5m";
  if (millions < 10) return "5to10m";
  if (millions < 20) return "10to20m";
  if (millions < 40) return "20to40m";
  if (millions < 80) return "40to80m";
  return "80mplus";
}

export function ageBucket(year: number): string {
  const age = new Date().getFullYear() - year;
  if (age <= 2) return "0to2";
  if (age <= 5) return "3to5";
  if (age <= 10) return "6to10";
  return "10plus";
}

/** The sparse feature vector the model scores each listing on. */
export function carFeatures(car: Vehicle): Record<string, number> {
  const features: Record<string, number> = {
    bias: 1,
    featured: car.featured ? 1 : 0,
    [`make:${car.make}`]: 1,
    [`model:${car.make} ${car.model}`]: 1,
    [`cond:${car.condition}`]: 1,
    [`price:${priceBucket(car.priceRwf)}`]: 1,
    [`year:${ageBucket(car.year)}`]: 1,
    "num:logPrice": Math.log10(Math.max(car.priceRwf, 1)) / 7,
  };
  if (car.fuel) features[`fuel:${car.fuel}`] = 1;
  if (car.transmission) features[`trans:${car.transmission}`] = 1;
  if (car.bodyType) features[`body:${car.bodyType}`] = 1;
  if (car.location) features[`loc:${car.location}`] = 1;
  if (car.color) features[`color:${car.color}`] = 1;

  const age = Math.max(0, new Date().getFullYear() - car.year);
  features["num:age"] = Math.min(age, 25) / 25;
  if (typeof car.mileageKm === "number") {
    features["num:mileage"] = Math.min(car.mileageKm, 300_000) / 300_000;
  }
  if (typeof car.views === "number") {
    features["num:popularity"] = Math.min(Math.log10(car.views + 1) / 4, 1);
  }
  return features;
}

function sanitizeWeights(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object") return {};
  const next: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw === "number" && Number.isFinite(raw)) {
      next[key] = Math.max(-MAX_WEIGHT, Math.min(MAX_WEIGHT, raw));
    }
  }
  return next;
}

export function loadModel(): RecModel {
  if (typeof window === "undefined") return emptyModel();
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<RecModel> | null;
    if (!parsed || parsed.version !== 1) return emptyModel();
    const events = Array.isArray(parsed.events)
      ? parsed.events.filter(
          (event): event is RecEvent =>
            Boolean(event?.id) &&
            typeof event.label === "number" &&
            typeof event.weight === "number" &&
            Boolean(event.features),
        )
      : [];
    return {
      version: 1,
      bias: typeof parsed.bias === "number" ? parsed.bias : 0,
      weights: sanitizeWeights(parsed.weights),
      events: events.slice(-MAX_EVENTS),
      trainedAt: typeof parsed.trainedAt === "string" ? parsed.trainedAt : "",
      steps: typeof parsed.steps === "number" ? parsed.steps : 0,
    };
  } catch {
    return emptyModel();
  }
}

function persist(model: RecModel) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(model));
  } catch {
    /* quota or private mode: keep the in-memory copy for this session */
  }
}

function rawScore(model: RecModel, features: Record<string, number>): number {
  let z = model.bias;
  for (const [key, value] of Object.entries(features)) {
    z += (model.weights[key] ?? 0) * value;
  }
  return z;
}

/** A signal this old counts for this much; taste moves, so training does too. */
const EVENT_HALF_LIFE_DAYS = 30;

function eventWeight(event: RecEvent): number {
  const parsed = Date.parse(event.at);
  const days = Number.isFinite(parsed) ? Math.max(0, (Date.now() - parsed) / 86_400_000) : 0;
  return event.weight * Math.pow(0.5, days / EVENT_HALF_LIFE_DAYS);
}

/** Weighted SGD pass over the stored events. */
function train(model: RecModel) {
  for (let epoch = 0; epoch < EPOCHS; epoch++) {
    for (const event of model.events) {
      const probability = sigmoid(rawScore(model, event.features));
      const gradient = (probability - event.label) * eventWeight(event);
      model.bias = Math.max(-MAX_WEIGHT, Math.min(MAX_WEIGHT, model.bias - LEARNING_RATE * gradient));
      for (const [key, value] of Object.entries(event.features)) {
        const current = model.weights[key] ?? 0;
        const next = current - LEARNING_RATE * (gradient * value + L2 * current);
        if (Math.abs(next) < 0.0005) delete model.weights[key];
        else model.weights[key] = Math.max(-MAX_WEIGHT, Math.min(MAX_WEIGHT, next));
      }
    }
  }
  model.steps += 1;
  model.trainedAt = new Date().toISOString();
}

function refresh() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(REFRESH_EVENT));
}

/**
 * Adds one signal and retrains. `label` is how much the buyer liked the car,
 * `weight` is how much this particular action should count.
 */
export function recordFeedback(car: Vehicle, label: number, weight: number, id = car.id): RecModel {
  const model = loadModel();
  try {
    model.events.push({
      id,
      features: carFeatures(car),
      label: Math.max(0, Math.min(1, label)),
      weight: Math.max(0.1, Math.min(5, weight)),
      at: new Date().toISOString(),
    });
    if (model.events.length > MAX_EVENTS) model.events = model.events.slice(-MAX_EVENTS);
    train(model);
    persist(model);
  } catch {
    // Never let a bad value or full storage break the tap that triggered it.
    return model;
  }
  refresh();
  return model;
}

/** A card tap is a weak positive: they wanted to know more. */
export function recordView(car: Vehicle) {
  recordFeedback(car, 1, 0.8);
}

/** -1..1 prediction from a loaded model. */
export function predict(model: RecModel, car: Vehicle): number {
  if (model.events.length < MIN_EVENTS) return 0;
  return 2 * sigmoid(rawScore(model, carFeatures(car))) - 1;
}

export function isTrained(model: RecModel): boolean {
  return model.events.length >= MIN_EVENTS;
}

/** Stable per-listing jitter: keeps cold-start ordering varied, not random each render. */
export function rankJitter(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return ((hash >>> 0) % 1000) / 1000;
}

/** Small debug snapshot (kept for future settings/debug screens). */
export function modelSummary() {
  const model = loadModel();
  const top = Object.entries(model.weights)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 8)
    .map(([feature, weight]) => ({ feature, weight: Number(weight.toFixed(3)) }));
  return {
    events: model.events.length,
    steps: model.steps,
    trainedAt: model.trainedAt,
    trained: isTrained(model),
    top,
  };
}
