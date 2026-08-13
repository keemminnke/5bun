import fs from "node:fs";
import path from "node:path";

/**
 * Build a throwaway database for the suite. Set DATABASE_URL *before* importing
 * anything that opens the connection — `@/db` resolves the path at import time.
 */
export default async function setup() {
  const file = path.join(process.cwd(), "data", "test.db");
  process.env.DATABASE_URL = "./data/test.db";
  process.env.XAI_API_KEY = "";

  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (const suffix of ["", "-shm", "-wal"]) {
    fs.rmSync(`${file}${suffix}`, { force: true });
  }

  const { migrate } = await import("drizzle-orm/better-sqlite3/migrator");
  const { db } = await import("@/db");
  migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });

  const { seed } = await import("@/db/seed");
  await seed();
}
