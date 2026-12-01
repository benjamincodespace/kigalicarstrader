"use client";

import { api } from "./api";
import type { Meta, Vehicle, VehicleDetail } from "./types";

// A page opened from the feed should paint at once, not after a round trip to
// the API. Everything the buyer is likely to open next is fetched ahead of the
// click (hover, focus or touch on a card) into this in-memory cache; pages read
// it on their first render and still revalidate in the background.

const MAX_AGE = 5 * 60 * 1000;

type Entry = { data: unknown; at: number };

const store = new Map<string, Entry>();
const pending = new Map<string, Promise<unknown>>();

export function peek<T>(key: string, maxAge = MAX_AGE): T | null {
  const hit = store.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > maxAge) {
    store.delete(key);
    return null;
  }
  return hit.data as T;
}

export function put<T>(key: string, data: T) {
  store.set(key, { data, at: Date.now() });
}

export function drop(key: string) {
  store.delete(key);
}

const vehicleKey = (id: string) => `vehicle:${id}`;

export function cachedVehicle(id: string): VehicleDetail | null {
  return peek<VehicleDetail>(vehicleKey(id));
}

export function putVehicle(id: string, data: VehicleDetail) {
  put(vehicleKey(id), data);
}

/** Fetches a car's page data before it is opened. Safe to call repeatedly. */
export function prefetchVehicle(id: string): Promise<VehicleDetail | null> {
  if (!id) return Promise.resolve(null);
  const key = vehicleKey(id);
  const running = pending.get(key);
  if (running) return running as Promise<VehicleDetail | null>;
  const job = api
    .vehicle(id)
    .then(({ data }) => {
      put(key, data);
      return data;
    })
    .catch(() => null)
    .finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}

/**
 * Warms cards the buyer is about to tap when there is no hover to go on
 * (phones and tablets). Runs while the browser is idle so it never competes
 * with the list that is already on screen.
 */
export function prefetchSoon(ids: string[]) {
  const unique = [...new Set(ids)].slice(0, 2).filter((id) => id && !cachedVehicle(id));
  if (!unique.length) return;
  const run = () => unique.forEach((id) => void prefetchVehicle(id));
  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void })
    .requestIdleCallback;
  if (typeof idle === "function") idle(run, { timeout: 1500 });
  else window.setTimeout(run, 500);
}

export const feedKey = "feed:newest";

export function cachedFeed(): Vehicle[] | null {
  return peek<Vehicle[]>(feedKey);
}

export const listKey = (params: string) => `list:${params}`;

export function cachedList(params: string): { cars: Vehicle[]; meta: Meta | null } | null {
  return peek<{ cars: Vehicle[]; meta: Meta | null }>(listKey(params));
}
