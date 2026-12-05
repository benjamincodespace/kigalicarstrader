"use client";

import type { Vehicle } from "./types";

/**
 * Cars this browser opened, newest first.
 *
 * Kept on the device only, like the local recommender: the home page uses it
 * to offer a way back to a listing the buyer was just comparing. The whole
 * card snapshot is stored so the rail paints without another round trip.
 */

const KEY = "kct:recently-viewed:v1";
const LIMIT = 12;

function isVehicle(row: unknown): row is Vehicle {
  const car = row as Vehicle | null;
  return Boolean(car && typeof car === "object" && typeof car.id === "string" && typeof car.make === "string");
}

function read(): Vehicle[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isVehicle).slice(0, LIMIT);
  } catch {
    return [];
  }
}

/** Recently opened cars, most recent first, optionally without the current one. */
export function recentlyViewed(excludeId?: string): Vehicle[] {
  return read().filter((car) => car.id !== excludeId);
}

/** Moves a car to the front of the list, dropping the previous snapshot. */
export function rememberViewed(car: Vehicle) {
  if (typeof window === "undefined" || !car?.id) return;
  try {
    const next = [car, ...read().filter((row) => row.id !== car.id)].slice(0, LIMIT);
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode or quota: the rail simply stays empty */
  }
}
