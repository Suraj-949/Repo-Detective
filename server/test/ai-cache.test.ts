import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AI_CACHE_SCHEMA_VERSION,
  buildCacheVersion,
  buildRequestFingerprint,
  computeAnalysisFingerprint,
  isCacheEntryUsable,
  retentionMsFromDays,
  stableStringify,
  type CacheVersionInput,
} from "../src/services/ai-cache.service.js";

const baseVersionInput: CacheVersionInput = {
  repositoryVersion: "commit-a",
  analysisFingerprint: "analysis-a",
  model: "openai/gpt-4o-mini",
  promptVersion: "prompt-a",
  temperature: 0.2,
  maxTokens: 2048,
  requestFingerprint: "request-a",
};

const analysis = {
  summary: "A small service.",
  techStack: [{ name: "TypeScript", category: "language" }],
  languages: [{ language: "TypeScript", files: 3, bytes: 100 }],
  totalFiles: 3,
  totalDirectories: 1,
};

test("cache schema version is explicit", () => {
  assert.equal(AI_CACHE_SCHEMA_VERSION, "ai-cache-v2");
});

test("a matching cache version is deterministic", () => {
  assert.equal(
    buildCacheVersion(baseVersionInput),
    buildCacheVersion({ ...baseVersionInput }),
  );
});

test("a new repository commit invalidates the cache version", () => {
  assert.notEqual(
    buildCacheVersion(baseVersionInput),
    buildCacheVersion({ ...baseVersionInput, repositoryVersion: "commit-b" }),
  );
});

test("a changed model invalidates the cache version", () => {
  assert.notEqual(
    buildCacheVersion(baseVersionInput),
    buildCacheVersion({ ...baseVersionInput, model: "openai/gpt-4o" }),
  );
});

test("a changed system prompt version invalidates the cache version", () => {
  assert.notEqual(
    buildCacheVersion(baseVersionInput),
    buildCacheVersion({ ...baseVersionInput, promptVersion: "prompt-b" }),
  );
});

test("generation configuration changes invalidate the cache version", () => {
  assert.notEqual(
    buildCacheVersion(baseVersionInput),
    buildCacheVersion({ ...baseVersionInput, temperature: 0.7 }),
  );
  assert.notEqual(
    buildCacheVersion(baseVersionInput),
    buildCacheVersion({ ...baseVersionInput, maxTokens: 4096 }),
  );
});

test("the same analysis output keeps the same fingerprint", () => {
  assert.equal(
    computeAnalysisFingerprint(analysis),
    computeAnalysisFingerprint({ ...analysis }),
  );
});

test("material analysis changes produce a new fingerprint", () => {
  assert.notEqual(
    computeAnalysisFingerprint(analysis),
    computeAnalysisFingerprint({ ...analysis, summary: "A different summary." }),
  );
  assert.notEqual(
    computeAnalysisFingerprint(analysis),
    computeAnalysisFingerprint({ ...analysis, totalFiles: 4 }),
  );
  assert.notEqual(
    computeAnalysisFingerprint(analysis),
    computeAnalysisFingerprint({
      ...analysis,
      languages: [{ language: "Rust", files: 1, bytes: 10 }],
    }),
  );
});

test("a missing analysis has a stable fingerprint", () => {
  assert.equal(computeAnalysisFingerprint(null), "no-analysis");
});

test("request fingerprints are stable and normalize file path order", () => {
  const messages = [{ role: "user", content: "Explain src/app.ts" }];

  assert.equal(
    buildRequestFingerprint(messages, ["b.ts", "a.ts"]),
    buildRequestFingerprint(messages, ["a.ts", "b.ts", "a.ts"]),
  );
});

test("different questions never share a request fingerprint", () => {
  assert.notEqual(
    buildRequestFingerprint([{ role: "user", content: "What is validation?" }]),
    buildRequestFingerprint([{ role: "user", content: "What is routing?" }]),
  );
});

test("different files never share a request fingerprint", () => {
  const messages = [{ role: "user", content: "Explain this file." }];

  assert.notEqual(
    buildRequestFingerprint(messages, ["src/app.ts"]),
    buildRequestFingerprint(messages, ["src/server.ts"]),
  );
});

test("stable stringify ignores object key order", () => {
  assert.equal(
    stableStringify({ b: 1, a: { d: 2, c: 3 } }),
    stableStringify({ a: { c: 3, d: 2 }, b: 1 }),
  );
});

test("retention converts days to milliseconds", () => {
  assert.equal(retentionMsFromDays(30), 30 * 86_400_000);
});

test("a matching, fresh entry is usable", () => {
  const now = new Date("2026-12-10T00:00:00.000Z");

  assert.equal(
    isCacheEntryUsable(
      { version: "v1", lastAccessedAt: new Date("2026-12-09T00:00:00.000Z") },
      "v1",
      now,
      retentionMsFromDays(30),
    ),
    true,
  );
});

test("an entry with an old version is not usable", () => {
  const now = new Date("2026-12-10T00:00:00.000Z");

  assert.equal(
    isCacheEntryUsable(
      { version: "v1", lastAccessedAt: now },
      "v2",
      now,
      retentionMsFromDays(30),
    ),
    false,
  );
});

test("an expired entry is not usable", () => {
  const now = new Date("2026-12-10T00:00:00.000Z");

  assert.equal(
    isCacheEntryUsable(
      { version: "v1", lastAccessedAt: new Date("2026-01-01T00:00:00.000Z") },
      "v1",
      now,
      retentionMsFromDays(30),
    ),
    false,
  );
});
