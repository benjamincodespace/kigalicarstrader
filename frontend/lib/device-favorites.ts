import type { Vehicle } from "./types";

/**
 * Favourites that work without an account.
 *
 * They used to live in localStorage; they now live in MongoDB behind the Go
 * API and are grouped by the device cookie the API sets, so the same hearts
 * follow the guest across tabs and survive a cleared cache. This module is the
 * browser's copy: one request fills it, the hearts read it without waiting, and
 * every toggle writes through to /api/v1/device-favorites. The same rows are
 * mirrored into localStorage, so the hearts and /favorites still work on a
 * phone or browser that is offline and after a cold start.
 */

const ENDPOINT = "/api/v1/device-favorites";
const LIMIT = 120;

export interface FavoriteRow {
  vehicle: Vehicle;
  at: string;
}

let rows: FavoriteRow[] = [];
let hydration: Promise<FavoriteRow[]> | null = null;
let hydrated = false;

/** Where this browser keeps its own copy of the saved cars. */
const STORAGE_KEY = "kct_favorites_v1";

function canStore(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

/** Reads the device copy; a blocked store (private mode, full quota) is empty. */
function readStore(): FavoriteRow[] {
  if (!canStore()) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return accept(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

/** Writes the device copy; failing to write never breaks the request. */
function writeStore(next: FavoriteRow[]): void {
  if (!canStore()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage is full or disabled; the in-memory list still works.
  }
}

function accept(payload: unknown): FavoriteRow[] {
  if (!Array.isArray(payload)) return [];
  return payload
    .filter((row): row is FavoriteRow => {
      const candidate = row as FavoriteRow | null;
      return typeof candidate?.vehicle?.id === "string" && candidate.vehicle.id.length > 0;
    })
    .slice(0, LIMIT);
}

async function call(url: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    credentials: "same-origin",
    cache: "no-store",
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });
  const body = (await res.json().catch(() => ({}))) as {
    data?: Record<string, unknown>;
    error?: string | { message?: string };
  };
  if (!res.ok) {
    const message =
      typeof body.error === "string" ? body.error : (body.error?.message ?? "Your favourites could not be reached right now.");
    throw new Error(message);
  }
  return body.data ?? {};
}

// Start from this device's copy so a heart is filled before the request lands.
rows = readStore();

/** Loads the saved cars once per page load; a failure is retried next call. */
export function hydrateFavorites(): Promise<FavoriteRow[]> {
  if (hydrated) return Promise.resolve(rows);
  if (!hydration) {
    hydration = call(ENDPOINT)
      .then((body) => {
        rows = accept(body.favorites);
        writeStore(rows);
        hydrated = true;
        return rows;
      })
      .catch((error: unknown) => {
        // Offline: whatever this device already saved is still readable.
        if (rows.length) {
          hydrated = true;
          return rows;
        }
        throw error;
      })
      .finally(() => {
        hydration = null;
      });
  }
  return hydration;
}

export async function loadFavorites(): Promise<Vehicle[]> {
  return (await hydrateFavorites()).map((row) => row.vehicle);
}

/** Reads the cache hydrateFavorites() filled; false until it has landed. */
export function isLocallyFavorite(id: string): boolean {
  return rows.some((row) => row.vehicle.id === id);
}

export function cachedFavorites(): Vehicle[] {
  return rows.map((row) => row.vehicle);
}

export async function saveFavorite(vehicle: Vehicle): Promise<void> {
  const previous = rows;
  rows = [{ vehicle, at: new Date().toISOString() }, ...rows.filter((row) => row.vehicle.id !== vehicle.id)].slice(
    0,
    LIMIT,
  );
  writeStore(rows);
  try {
    await call(ENDPOINT, { method: "POST", body: JSON.stringify({ vehicle }) });
  } catch (error) {
    rows = previous;
    writeStore(rows);
    throw error;
  }
}

export async function removeFavorite(id: string): Promise<void> {
  const previous = rows;
  rows = rows.filter((row) => row.vehicle.id !== id);
  writeStore(rows);
  try {
    await call(`${ENDPOINT}?vehicleId=${encodeURIComponent(id)}`, { method: "DELETE" });
  } catch (error) {
    rows = previous;
    writeStore(rows);
    throw error;
  }
}

/** Returns the new saved state. */
export async function toggleFavorite(vehicle: Vehicle): Promise<boolean> {
  if (isLocallyFavorite(vehicle.id)) {
    await removeFavorite(vehicle.id);
    return false;
  }
  await saveFavorite(vehicle);
  return true;
}

/** Server rows win, saved-only rows fill in for guests and unreachable listings. */
export function mergeFavorites(fromApi: Vehicle[], fromStore: Vehicle[] = cachedFavorites()): Vehicle[] {
  const seen = new Set(fromApi.map((vehicle) => vehicle.id));
  return [...fromApi, ...fromStore.filter((vehicle) => !seen.has(vehicle.id))];
}
