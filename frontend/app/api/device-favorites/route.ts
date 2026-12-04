import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { addDeviceFavorite, listDeviceFavorites, removeDeviceFavorite } from "@/lib/favorites-db";

/**
 * The heart and /favorites talk to this handler, so the saved cars live in
 * Postgres instead of localStorage. Visitors stay anonymous: the device cookie
 * only groups one browser's hearts together.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEVICE_COOKIE = "kct_device";
const DEVICE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function deviceId(): Promise<{ id: string; fresh: boolean }> {
  const jar = await cookies();
  const stored = jar.get(DEVICE_COOKIE)?.value ?? "";
  if (DEVICE_ID.test(stored)) return { id: stored, fresh: false };
  return { id: crypto.randomUUID(), fresh: true };
}

function reply(body: unknown, status: number, device: { id: string; fresh: boolean }) {
  const res = NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
  if (device.fresh) {
    res.cookies.set(DEVICE_COOKIE, device.id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return res;
}

export async function GET() {
  const device = await deviceId();
  try {
    return reply({ favorites: await listDeviceFavorites(device.id) }, 200, device);
  } catch (error) {
    console.error("device favorites: could not list", error);
    return reply({ error: "Your saved cars could not be loaded. Try again in a moment." }, 503, device);
  }
}

export async function POST(request: NextRequest) {
  const device = await deviceId();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return reply({ error: "Send the car you want to save as JSON." }, 400, device);
  }

  try {
    const saved = await addDeviceFavorite(device.id, (body as { vehicle?: unknown } | null)?.vehicle);
    if (!saved) {
      return reply({ error: "That car is missing its id, make, model, year, price or photos." }, 400, device);
    }
    return reply({ favorite: true }, 200, device);
  } catch (error) {
    console.error("device favorites: could not save", error);
    return reply({ error: "Your favourite could not be saved. Try again in a moment." }, 503, device);
  }
}

export async function DELETE(request: NextRequest) {
  const device = await deviceId();
  const vehicleId = request.nextUrl.searchParams.get("vehicleId")?.trim() ?? "";
  if (!vehicleId) {
    return reply({ error: "Which car should be removed? Pass vehicleId." }, 400, device);
  }

  try {
    await removeDeviceFavorite(device.id, vehicleId);
    return reply({ favorite: false }, 200, device);
  } catch (error) {
    console.error("device favorites: could not remove", error);
    return reply({ error: "That favourite could not be removed. Try again in a moment." }, 503, device);
  }
}
