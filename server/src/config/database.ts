import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client.js";
import { env } from "./env.js";

/**
 * Prisma 7 requires a driver adapter. The generated client is emitted to
 * `server/generated/prisma` by the `prisma-client` generator.
 */
const adapter = new PrismaPg({ connectionString: env.DATABASE_URL });

export const prisma = new PrismaClient({
  adapter,
  log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
});

export type DatabaseClient = typeof prisma;

/**
 * Verifies that the database is reachable. Throws on failure; callers decide
 * whether that is fatal (startup) or should produce a degraded response.
 */
export async function connectDatabase(): Promise<void> {
  await prisma.$queryRaw`SELECT 1`;
}

/**
 * Closes the pool. Safe to call multiple times.
 */
export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}
