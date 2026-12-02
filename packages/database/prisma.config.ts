import { config as loadEnv } from "dotenv";
import { defineConfig } from "prisma/config";

// Prisma 7: connection URLs live here, not in schema.prisma.
// All `pnpm db:*` scripts run with this package as cwd, so the root .env is two levels up.
loadEnv({ path: "../../.env" });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // `prisma generate` / `validate` don't need a live DB, so fall back to a dummy URL.
    url: process.env.DATABASE_URL ?? "postgresql://placeholder:placeholder@localhost:5432/placeholder",
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL,
  },
});
