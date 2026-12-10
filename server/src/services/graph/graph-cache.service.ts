import { createHash } from "node:crypto";

/**
 * Pure graph cache-key helpers. Keeping these free of Prisma/env imports makes
 * versioning rules unit-testable.
 */

export interface GraphCacheKeyInput {
  /** Latest commit SHA when known, otherwise the analysed snapshot id. */
  repositoryVersion: string;
  analysisId: string;
  parserVersion: string;
  schemaVersion: string;
  options: { includeTests: boolean };
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * The cache key changes when any input that can alter graph output changes:
 * commit, analysed snapshot, parser semantics, payload schema, or options.
 * A 64-char hex digest stays far below the 200-char key budget.
 */
export function buildGraphCacheKey(input: GraphCacheKeyInput): string {
  return sha256Hex(
    [
      input.schemaVersion,
      input.parserVersion,
      input.repositoryVersion,
      input.analysisId,
      input.options.includeTests ? "tests:on" : "tests:off",
    ].join("|"),
  );
}

export function computeRepositoryVersion(
  lastCommitSha: string | null | undefined,
  analysisId: string,
): string {
  const sha = lastCommitSha?.trim();
  return sha && sha.length > 0 ? sha : analysisId;
}
