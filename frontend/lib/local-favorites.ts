import type { Vehicle } from "./types";

/**
 * Favourites that work without an account. Guests can like a car and it stays
 * on this device; signed-in buyers get the same local copy so a flaky or
 * offline API never loses the heart they just tapped.
 */

const KEY = "kct:favorites";
const LIMIT = 120;

interface FavoriteRow {
  vehicle: Vehicle;
  at: string;
}

function read(): FavoriteRow[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as FavoriteRow[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((row) => row?.vehicle?.id);
  } catch {
    return [];
  }
}

function write(rows: FavoriteRow[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(rows.slice(0, LIMIT)));
  } catch {
    /* quota or private mode: the heart still toggles for this session */
  }
}

export function readLocalFavorites(): Vehicle[] {
  return read().map((row) => row.vehicle);
}

export function isLocallyFavorite(id: string): boolean {
  return read().some((row) => row.vehicle.id === id);
}

export function saveLocalFavorite(vehicle: Vehicle) {
  write([
    { vehicle, at: new Date().toISOString() },
    ...read().filter((row) => row.vehicle.id !== vehicle.id),
  ]);
}

export function removeLocalFavorite(id: string) {
  write(read().filter((row) => row.vehicle.id !== id));
}

/** Returns the new liked state. */
export function toggleLocalFavorite(vehicle: Vehicle): boolean {
  if (isLocallyFavorite(vehicle.id)) {
    removeLocalFavorite(vehicle.id);
    return false;
  }
  saveLocalFavorite(vehicle);
  return true;
}

/** Server rows win, local-only rows fill in for guests/offline. */
export function mergeLocalFavorites(server: Vehicle[]): Vehicle[] {
  const seen = new Set(server.map((vehicle) => vehicle.id));
  return [...server, ...readLocalFavorites().filter((vehicle) => !seen.has(vehicle.id))];
}
