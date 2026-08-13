import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

export type Db = ReturnType<typeof createDb>;

function resolveDbPath(): string {
  const raw = process.env.DATABASE_URL ?? "./data/5bun.db";
  const file = raw.replace(/^file:/, "");
  return path.isAbsolute(file) ? file : path.join(process.cwd(), file);
}

function createDb() {
  const file = resolveDbPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  // Hold contention is resolved by IMMEDIATE transactions; give writers a moment.
  sqlite.pragma("busy_timeout = 5000");
  return { sqlite, orm: drizzle(sqlite, { schema }) };
}

// Next.js dev recompiles modules; keep one sqlite handle per process.
const globalForDb = globalThis as unknown as { __fivebunDb?: ReturnType<typeof createDb> };

const instance = globalForDb.__fivebunDb ?? createDb();
if (process.env.NODE_ENV !== "production") globalForDb.__fivebunDb = instance;

export const db = instance.orm;
export const sqlite = instance.sqlite;
export { schema };

/**
 * Run `fn` inside a write transaction that takes the write lock immediately.
 *
 * Deferred transactions in SQLite only take the write lock on first write, which
 * lets two readers both see "1 left" before either reserves it. Every stock-touching
 * path (holds, pickup, receiving) must go through here.
 */
export function inWriteTransaction<T>(fn: () => T): T {
  const tx = instance.sqlite.transaction(fn);
  return tx.immediate();
}
