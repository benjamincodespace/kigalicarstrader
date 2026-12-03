#!/usr/bin/env node
/**
 * Applies db/migrations/*.sql to the Prisma Postgres database in name order.
 *
 *   node --env-file=.env scripts/db-migrate.mjs
 *
 * Every file is wrapped in a transaction and written with "if not exists", so
 * running it again is harmless. It never drops or truncates anything.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(here, "..", "db", "migrations");
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error("DATABASE_URL is not set. Run: node --env-file=.env scripts/db-migrate.mjs");
  process.exit(1);
}

const files = (await readdir(migrationsDir)).filter((file) => file.endsWith(".sql")).sort();
if (!files.length) {
  console.log("No migrations in db/migrations.");
  process.exit(0);
}

const pool = new pg.Pool({ connectionString, max: 1 });

try {
  for (const file of files) {
    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query(sql);
      await client.query("commit");
      console.log(`applied ${file}`);
    } catch (error) {
      await client.query("rollback");
      console.error(`failed ${file}: ${error.message}`);
      process.exitCode = 1;
      break;
    } finally {
      client.release();
    }
  }
} finally {
  await pool.end();
}
