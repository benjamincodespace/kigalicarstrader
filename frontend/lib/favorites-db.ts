import type { Vehicle } from "./types";
import { db } from "./db";

/**
 * The visitor's saved cars, in the device_favorites table.
 *
 * Every value travels as a query parameter; the vehicle snapshot is the
 * listing card the heart was tapped on, so /favorites can draw it even when the
 * Go API cannot be reached.
 */

export interface StoredFavorite {
  vehicle: Vehicle;
  at: string;
}

/** The same cap the device-side list always had. */
export const MAX_FAVORITES = 120;

/**
 * The client sends back the card it is showing, so only the fields the card
 * needs are checked: an id and enough listing detail to render it later.
 */
export function parseVehicle(value: unknown): Vehicle | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<Vehicle>;
  if (typeof candidate.id !== "string" || !candidate.id.trim() || candidate.id.length > 120) return null;
  if (typeof candidate.make !== "string" || !candidate.make.trim()) return null;
  if (typeof candidate.model !== "string" || !candidate.model.trim()) return null;
  if (typeof candidate.year !== "number" || !Number.isFinite(candidate.year)) return null;
  if (typeof candidate.priceRwf !== "number" || !Number.isFinite(candidate.priceRwf)) return null;
  if (!Array.isArray(candidate.images)) return null;
  return candidate as Vehicle;
}

export async function listDeviceFavorites(deviceId: string): Promise<StoredFavorite[]> {
  const { rows } = await db().query<{ vehicle: unknown; created_at: Date }>(
    `select vehicle, created_at
       from device_favorites
      where device_id = $1
      order by created_at desc
      limit $2`,
    [deviceId, MAX_FAVORITES],
  );

  return rows.flatMap((row) => {
    const vehicle = parseVehicle(row.vehicle);
    if (!vehicle) return [];
    return [{ vehicle, at: row.created_at.toISOString() }];
  });
}

/** Saves the car for this device, or refreshes the snapshot if it is already saved. */
export async function addDeviceFavorite(deviceId: string, value: unknown): Promise<Vehicle | null> {
  const vehicle = parseVehicle(value);
  if (!vehicle) return null;

  await db().query(
    `insert into device_favorites (device_id, vehicle_id, vehicle)
          values ($1, $2, $3::jsonb)
     on conflict (device_id, vehicle_id)
       do update set vehicle = excluded.vehicle, created_at = now()`,
    [deviceId, vehicle.id, JSON.stringify(vehicle)],
  );

  return vehicle;
}

/** Returns false when the car was not saved for this device. */
export async function removeDeviceFavorite(deviceId: string, vehicleId: string): Promise<boolean> {
  const { rowCount } = await db().query(
    `delete from device_favorites where device_id = $1 and vehicle_id = $2`,
    [deviceId, vehicleId],
  );
  return (rowCount ?? 0) > 0;
}
