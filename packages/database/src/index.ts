import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/client";

export * from "./generated/client";

/**
 * Prisma 7 requires an explicit driver adapter. Use this factory (API, seed, scripts) so
 * connection settings stay in one place.
 *
 * Conventions enforced across the codebase:
 *  - Money columns are DECIMAL(12,2) (Prisma.Decimal). Never convert to JS floats for arithmetic.
 *  - DateTime columns are stored/returned in UTC. Convert to Asia/Dili only at the edges
 *    (see `@jackstl/shared` time helpers).
 */
export function createPrismaClient(
  connectionString: string | undefined = process.env.DATABASE_URL,
  log: ("query" | "info" | "warn" | "error")[] = ["warn", "error"],
): PrismaClient {
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }), log });
}
