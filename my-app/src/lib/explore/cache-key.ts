const CACHE_KEY_VERSION = "explore-v2";
export const CACHE_KEY_MAX_LENGTH = 200;

/**
 * Deterministic 64-bit-ish hash built from two independent 32-bit FNV-1a
 * passes. It is synchronous (unlike Web Crypto), stable across sessions, and
 * safe for long questions or prompts containing arbitrary characters.
 */
export function hashText(input: string): string {
  return `${fnv1a32(input, 0x811c9dc5)}${fnv1a32(input, 0x9e3779b9)}`;
}

function fnv1a32(input: string, seed: number): string {
  let hash = seed >>> 0;

  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }

  return hash.toString(16).padStart(8, "0");
}

function slug(value: string, maxLength: number): string {
  const normalized = value
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized.slice(0, maxLength) || "value";
}

function limit(key: string): string {
  return key.slice(0, CACHE_KEY_MAX_LENGTH);
}

export interface FileCacheKeyInput {
  path: string;
  mode: string;
  section?: number;
  focus?: string;
}

/**
 * Builds a bounded, deterministic key for a file explanation.
 *
 * The file path, explanation type, walkthrough section, and any free-form
 * function/question focus are all part of the identity, so different files,
 * modes, sections and questions can never intentionally share an entry.
 */
export function buildFileCacheKey(input: FileCacheKeyInput): string {
  const fileName = input.path.split("/").pop() ?? "file";
  const base = [
    CACHE_KEY_VERSION,
    "file",
    slug(fileName, 40),
    hashText(input.path),
    slug(input.mode, 24),
  ].join(":");

  if (input.section !== undefined) {
    return limit(`${base}:section:${input.section}`);
  }

  if (input.focus !== undefined) {
    return limit(`${base}:focus:${hashText(input.focus.trim())}`);
  }

  return limit(base);
}

/**
 * Builds a bounded key for a predefined task card. The prompt and attached
 * files are hashed so changing either produces a distinct entry.
 */
export function buildTaskCacheKey(
  title: string,
  prompt: string,
  filePaths: readonly string[] = [],
): string {
  const normalizedPaths = Array.from(new Set(filePaths.map((path) => path.trim()))).sort();

  return limit(
    [
      CACHE_KEY_VERSION,
      "task",
      slug(title, 48),
      hashText(prompt),
      hashText(normalizedPaths.join("\n")),
    ].join(":"),
  );
}
