import { createHash } from "node:crypto";

/**
 * Pure cache-versioning helpers. They deliberately do not import Prisma or the
 * validated environment so they can be unit-tested without a database.
 */

/** Bump this when the meaning of a cache version changes. */
export const AI_CACHE_SCHEMA_VERSION = "ai-cache-v2";

export const MS_PER_DAY = 86_400_000;

export type AiCacheStatus = "hit" | "fresh" | "regenerated";

export interface CacheVersionInput {
  /** Latest commit SHA when known, otherwise the latest completed analysis id. */
  repositoryVersion: string;
  /** Hash of the material deterministic analysis output. */
  analysisFingerprint: string;
  model: string;
  /** Hash of the system prompt so prompt edits invalidate old answers. */
  promptVersion: string;
  temperature: number;
  maxTokens: number;
  /** Hash of the user messages and attached file paths. */
  requestFingerprint: string;
}

export interface CacheEntryUsabilityInput {
  version: string;
  lastAccessedAt: Date;
}

export interface ChatMessageLike {
  role: string;
  content: string;
}

export interface AnalysisFingerprintInput {
  summary: string | null;
  techStack: unknown;
  languages: unknown;
  totalFiles: number;
  totalDirectories: number;
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function canonicalize(value: unknown): unknown {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map((entry) => canonicalize(entry));
  }

  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};

    for (const key of Object.keys(record).sort()) {
      result[key] = canonicalize(record[key]);
    }

    return result;
  }

  return value;
}

/** JSON serialization with recursively sorted object keys. */
export function stableStringify(value: unknown): string {
  const serialized = JSON.stringify(canonicalize(value));
  return serialized === undefined ? "null" : serialized;
}

export function buildRequestFingerprint(
  messages: readonly ChatMessageLike[],
  filePaths: readonly string[] = [],
): string {
  const normalizedPaths = Array.from(new Set(filePaths.map((path) => path.trim()))).sort();

  return sha256Hex(
    stableStringify({
      messages: messages.map((message) => ({
        role: message.role,
        content: message.content,
      })),
      filePaths: normalizedPaths,
    }),
  );
}

export function computeAnalysisFingerprint(
  analysis: AnalysisFingerprintInput | null,
): string {
  if (!analysis) {
    return "no-analysis";
  }

  return sha256Hex(
    stableStringify({
      summary: analysis.summary,
      techStack: analysis.techStack,
      languages: analysis.languages,
      totalFiles: analysis.totalFiles,
      totalDirectories: analysis.totalDirectories,
    }),
  );
}

export function buildCacheVersion(input: CacheVersionInput): string {
  return sha256Hex(
    stableStringify({
      schema: AI_CACHE_SCHEMA_VERSION,
      repositoryVersion: input.repositoryVersion,
      analysisFingerprint: input.analysisFingerprint,
      model: input.model,
      promptVersion: input.promptVersion,
      temperature: input.temperature,
      maxTokens: input.maxTokens,
      requestFingerprint: input.requestFingerprint,
    }),
  );
}

export function retentionMsFromDays(days: number): number {
  return Math.max(0, days) * MS_PER_DAY;
}

/**
 * An entry is usable only when its version matches the current deterministic
 * version and it has been accessed within the retention window. A stale row is
 * never returned as a cache hit.
 */
export function isCacheEntryUsable(
  entry: CacheEntryUsabilityInput,
  expectedVersion: string,
  now: Date,
  retentionMs: number,
): boolean {
  if (entry.version !== expectedVersion) {
    return false;
  }

  const age = now.getTime() - entry.lastAccessedAt.getTime();
  return age <= retentionMs;
}

/** Trims an intent key and enforces the API/DB-safe upper bound. */
export function normalizeCacheKey(key: string, maxLength = 200): string | null {
  const trimmed = key.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return trimmed.slice(0, maxLength);
}
