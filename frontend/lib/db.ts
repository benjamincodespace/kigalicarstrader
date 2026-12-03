import { Pool } from "pg";

/**
 * The Prisma Postgres database behind the visitor's saved cars.
 *
 * Next.js re-evaluates modules on every edit in development, so the pool is
 * parked on globalThis: one set of connections per server process instead of
 * one per hot reload.
 */
const globalForDb = globalThis as unknown as { kctFavoritesPool?: Pool };

export function db(): Pool {
  if (!globalForDb.kctFavoritesPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is not set. Add it to .env (see .env.example) and restart the server.");
    }
    globalForDb.kctFavoritesPool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }
  return globalForDb.kctFavoritesPool;
}
