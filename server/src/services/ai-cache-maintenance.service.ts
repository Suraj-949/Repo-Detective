import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { retentionMsFromDays } from "./ai-cache.service.js";

export interface CacheCleanupResult {
  explanations: number;
  locks: number;
}

let cleanupTimer: NodeJS.Timeout | null = null;

export function cacheRetentionCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - retentionMsFromDays(env.AI_CACHE_RETENTION_DAYS));
}

/**
 * Deletes explanations that have not been served inside the retention window
 * and leases that expired because a process stopped unexpectedly.
 */
export async function cleanupAiCache(now: Date = new Date()): Promise<CacheCleanupResult> {
  const [explanations, locks] = await Promise.all([
    prisma.aiExplanation.deleteMany({
      where: { lastAccessedAt: { lt: cacheRetentionCutoff(now) } },
    }),
    prisma.aiExplanationLock.deleteMany({
      where: { expiresAt: { lt: now } },
    }),
  ]);

  return { explanations: explanations.count, locks: locks.count };
}

async function runCleanup(): Promise<void> {
  try {
    const result = await cleanupAiCache();
    if (result.explanations > 0 || result.locks > 0) {
      console.log(
        `[ai-cache] cleanup removed ${result.explanations} expired explanation(s) and ${result.locks} stale lock(s).`,
      );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[ai-cache] cleanup failed: ${message}`);
  }
}

/**
 * Schedules periodic cache maintenance. The timer is unref'ed so it does not
 * keep the process alive during shutdown.
 */
export function startAiCacheMaintenance(): void {
  if (cleanupTimer) {
    return;
  }

  void runCleanup();

  cleanupTimer = setInterval(() => {
    void runCleanup();
  }, env.AI_CACHE_CLEANUP_INTERVAL_MS);
  cleanupTimer.unref();
}

export function stopAiCacheMaintenance(): void {
  if (!cleanupTimer) {
    return;
  }

  clearInterval(cleanupTimer);
  cleanupTimer = null;
}
