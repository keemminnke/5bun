import path from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { loadEnvFiles } from "@/lib/env";

loadEnvFiles();

async function main() {
  const { db } = await import("./index");
  const folder = path.join(process.cwd(), "drizzle");
  migrate(db, { migrationsFolder: folder });
  console.log("✔ migrations applied");
}

main().catch((error) => {
  console.error("migration failed:", error);
  process.exit(1);
});
