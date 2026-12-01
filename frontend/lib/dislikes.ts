import type { DislikedVehicle, Vehicle } from "./types";

/**
 * Local copy of the "Not interested" list. The API is the source of truth, but
 * a deployment without the dislikes endpoints (or an unreachable API) would
 * otherwise lose the car the buyer just removed, so the reason is also kept on
 * this device and merged back in.
 */

const KEY = "kct.dislikes";
const LIMIT = 60;

export function readLocalDislikes(): DislikedVehicle[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as DislikedVehicle[]) : [];
    return Array.isArray(parsed) ? parsed.filter((row) => row?.vehicle?.id) : [];
  } catch {
    return [];
  }
}

function write(rows: DislikedVehicle[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(rows.slice(0, LIMIT)));
  } catch {
    /* storage may be unavailable; the card is still hidden for this session */
  }
}

export function saveLocalDislike(vehicle: Vehicle, reason: string) {
  if (typeof window === "undefined") return;
  const row: DislikedVehicle = { vehicle, reason, createdAt: new Date().toISOString() };
  write([row, ...readLocalDislikes().filter((r) => r.vehicle.id !== vehicle.id)]);
}

export function removeLocalDislike(vehicleId: string) {
  if (typeof window === "undefined") return;
  write(readLocalDislikes().filter((r) => r.vehicle.id !== vehicleId));
}

export function localDislikeIDs(): string[] {
  return readLocalDislikes().map((row) => row.vehicle.id);
}

/** Server rows win; locally kept ones fill in for cars the API does not know. */
export function mergeDislikes(fromServer: DislikedVehicle[], fromDevice: DislikedVehicle[]): DislikedVehicle[] {
  const seen = new Set(fromServer.map((row) => row.vehicle.id));
  return [...fromServer, ...fromDevice.filter((row) => !seen.has(row.vehicle.id))];
}
