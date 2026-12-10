import { posix } from "node:path";
import { GRAPH_SOURCE_EXTENSIONS } from "./dependency-extractor.service.js";

/**
 * Pure module-specifier resolution for repository-internal imports.
 *
 * Only paths that exist in the analysed file index are ever returned, so an
 * external npm package can never become a fake internal node.
 */

export interface PathAliasRule {
  prefix: string;
  suffix: string;
  targets: readonly string[];
}

export interface ModuleResolutionConfig {
  /** Repository-relative base directory, "" for the repository root. */
  baseUrl: string;
  aliases: readonly PathAliasRule[];
}

export const DEFAULT_RESOLUTION_CONFIG: ModuleResolutionConfig = {
  baseUrl: "",
  aliases: [],
};

export interface FileIndex {
  readonly paths: ReadonlySet<string>;
  /** Lowercase path -> original path, only when unambiguous. */
  readonly caseInsensitive: ReadonlyMap<string, string>;
}

const SOURCE_EXTENSIONS = GRAPH_SOURCE_EXTENSIONS.map((extension) => `.${extension}`);
const JS_EXTENSIONS = new Set([".js", ".jsx", ".mjs", ".cjs"]);

/** Extensions of emitted JavaScript that may map back to TypeScript sources. */
const JS_TO_TS: Readonly<Record<string, readonly string[]>> = {
  ".js": [".ts", ".tsx"],
  ".jsx": [".tsx"],
  ".mjs": [".mts"],
  ".cjs": [".cts"],
};

export function buildFileIndex(paths: Iterable<string>): FileIndex {
  const pathSet = new Set<string>();
  const caseInsensitive = new Map<string, string>();
  const ambiguous = new Set<string>();

  for (const path of paths) {
    const normalized = path.replace(/^\.\//, "");
    if (normalized.length === 0) {
      continue;
    }
    pathSet.add(normalized);

    const key = normalized.toLowerCase();
    if (ambiguous.has(key)) {
      continue;
    }
    const existing = caseInsensitive.get(key);
    if (existing !== undefined && existing !== normalized) {
      caseInsensitive.delete(key);
      ambiguous.add(key);
      continue;
    }
    caseInsensitive.set(key, normalized);
  }

  return { paths: pathSet, caseInsensitive };
}

/**
 * Normalizes a repository-relative path and rejects anything that could escape
 * the repository root. Returns null for unsafe input.
 */
export function normalizeRepositoryPath(value: string): string | null {
  if (value.length === 0 || value.length > 1024) {
    return null;
  }
  if (value.includes("\\") || value.includes("\0") || value.startsWith("/")) {
    return null;
  }

  const normalized = posix.normalize(value);
  if (normalized === "." || normalized === "..") {
    return null;
  }
  if (normalized.startsWith("../") || normalized.startsWith("/")) {
    return null;
  }

  const segments = normalized.split("/");
  if (segments.some((segment) => segment.length === 0 || segment === "." || segment === "..")) {
    return null;
  }

  return normalized;
}

export function dirnameOf(filePath: string): string {
  const directory = posix.dirname(filePath);
  return directory === "." ? "" : directory;
}

export function isRelativeSpecifier(specifier: string): boolean {
  return (
    specifier === "." ||
    specifier === ".." ||
    specifier.startsWith("./") ||
    specifier.startsWith("../")
  );
}

/**
 * Removes comments and trailing commas so `tsconfig.json` (JSONC) can be read
 * with JSON.parse. Handles strings so `//` inside values is preserved.
 */
function stripJsonComments(input: string): string {
  let output = "";
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;
  let escaped = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index] ?? "";
    const next = input[index + 1] ?? "";

    if (inLineComment) {
      if (char === "\n") {
        inLineComment = false;
        output += char;
      }
      continue;
    }

    if (inBlockComment) {
      if (char === "*" && next === "/") {
        inBlockComment = false;
        index += 1;
      }
      continue;
    }

    if (inString) {
      output += char;
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      output += char;
      continue;
    }

    if (char === "/" && next === "/") {
      inLineComment = true;
      index += 1;
      continue;
    }

    if (char === "/" && next === "*") {
      inBlockComment = true;
      index += 1;
      continue;
    }

    output += char;
  }

  return output.replace(/,(\s*[}\]])/g, "$1");
}

function readRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Reads `compilerOptions.baseUrl` and `compilerOptions.paths` from a
 * tsconfig/jsconfig document. Invalid documents fall back to no aliases.
 */
export function parseModuleResolutionConfig(tsconfigText: string | null | undefined): ModuleResolutionConfig {
  if (!tsconfigText || tsconfigText.trim().length === 0) {
    return DEFAULT_RESOLUTION_CONFIG;
  }

  let document: unknown;
  try {
    document = JSON.parse(stripJsonComments(tsconfigText));
  } catch {
    return DEFAULT_RESOLUTION_CONFIG;
  }

  const root = readRecord(document);
  const compilerOptions = root ? readRecord(root["compilerOptions"]) : null;
  if (!compilerOptions) {
    return DEFAULT_RESOLUTION_CONFIG;
  }

  const rawBaseUrl = compilerOptions["baseUrl"];
  const baseUrl =
    typeof rawBaseUrl === "string" ? (normalizeRepositoryPath(rawBaseUrl.replace(/^\.\//, "")) ?? "") : "";

  const paths = readRecord(compilerOptions["paths"]);
  if (!paths) {
    return { baseUrl, aliases: [] };
  }

  const aliases: PathAliasRule[] = [];

  for (const [pattern, rawTargets] of Object.entries(paths)) {
    if (!Array.isArray(rawTargets)) {
      continue;
    }
    const targets = rawTargets.filter((target): target is string => typeof target === "string");
    if (targets.length === 0) {
      continue;
    }

    const starIndex = pattern.indexOf("*");
    if (starIndex === -1) {
      aliases.push({ prefix: pattern, suffix: "", targets });
      continue;
    }
    aliases.push({
      prefix: pattern.slice(0, starIndex),
      suffix: pattern.slice(starIndex + 1),
      targets,
    });
  }

  // Match the most specific (longest) alias first.
  aliases.sort((a, b) => b.prefix.length + b.suffix.length - (a.prefix.length + a.suffix.length));
  return { baseUrl, aliases };
}

function expandCandidates(base: string): string[] {
  const trimmed = base.endsWith("/") ? base.slice(0, -1) : base;
  if (trimmed.length === 0) {
    return [];
  }

  const extension = posix.extname(trimmed).toLowerCase();
  if (extension.length > 0) {
    const candidates = [trimmed];
    const replacements = JS_TO_TS[extension];
    if (replacements) {
      const withoutExtension = trimmed.slice(0, -extension.length);
      for (const replacement of replacements) {
        candidates.push(`${withoutExtension}${replacement}`);
      }
    }
    return candidates;
  }

  const candidates = [trimmed];
  for (const sourceExtension of SOURCE_EXTENSIONS) {
    candidates.push(`${trimmed}${sourceExtension}`);
  }
  for (const sourceExtension of SOURCE_EXTENSIONS) {
    candidates.push(posix.join(trimmed, `index${sourceExtension}`));
  }
  return candidates;
}

function lookup(index: FileIndex, candidate: string): string | null {
  if (index.paths.has(candidate)) {
    return candidate;
  }
  const lower = candidate.toLowerCase();
  const match = index.caseInsensitive.get(lower);
  return match ?? null;
}

function matchAliasTargets(
  specifier: string,
  config: ModuleResolutionConfig,
): string[] {
  for (const alias of config.aliases) {
    if (!specifier.startsWith(alias.prefix)) {
      continue;
    }
    if (alias.suffix.length > 0 && !specifier.endsWith(alias.suffix)) {
      continue;
    }
    const end = alias.suffix.length > 0 ? specifier.length - alias.suffix.length : specifier.length;
    if (end < alias.prefix.length) {
      continue;
    }
    const wildcard = specifier.slice(alias.prefix.length, end);

    const resolved: string[] = [];
    for (const target of alias.targets) {
      const replaced = target.includes("*") ? target.replace("*", wildcard) : target;
      const relative = normalizeRepositoryPath(
        config.baseUrl ? posix.join(config.baseUrl, replaced) : replaced.replace(/^\.\//, ""),
      );
      if (relative) {
        resolved.push(relative);
      }
    }
    return resolved;
  }

  return [];
}

/**
 * Resolves an import specifier to a repository-relative file path, or null when
 * it is an external package or cannot be resolved to an included file.
 */
export function resolveDependency(
  specifier: string,
  fromPath: string,
  index: FileIndex,
  config: ModuleResolutionConfig,
): string | null {
  const trimmed = specifier.trim();
  if (trimmed.length === 0 || trimmed.includes("\0")) {
    return null;
  }

  // Data/URL imports are never repository files.
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith("//")) {
    return null;
  }

  if (trimmed.startsWith("/")) {
    return null;
  }

  const bases: string[] = [];

  if (isRelativeSpecifier(trimmed)) {
    const sourceDirectory = dirnameOf(fromPath);
    const joined = posix.join(sourceDirectory, trimmed);
    const normalized = normalizeRepositoryPath(joined);
    if (!normalized) {
      return null;
    }
    bases.push(normalized);
  } else if (/^[^./]/.test(trimmed)) {
    const aliasTargets = matchAliasTargets(trimmed, config);
    for (const target of aliasTargets) {
      const normalized = normalizeRepositoryPath(target);
      if (normalized) {
        bases.push(normalized);
      }
    }

    if (config.baseUrl.length > 0) {
      const withBase = normalizeRepositoryPath(posix.join(config.baseUrl, trimmed));
      if (withBase) {
        bases.push(withBase);
      }
    }

    const rootRelative = normalizeRepositoryPath(trimmed);
    if (rootRelative) {
      bases.push(rootRelative);
    }
  } else {
    return null;
  }

  for (const base of bases) {
    for (const candidate of expandCandidates(base)) {
      const match = lookup(index, candidate);
      if (match) {
        return match;
      }
    }
  }

  return null;
}

/**
 * True when a specifier points into the repository rather than an installed
 * package. Used only to report unresolved internal imports honestly.
 */
export function looksLikeInternalSpecifier(
  specifier: string,
  config: ModuleResolutionConfig,
): boolean {
  if (isRelativeSpecifier(specifier)) {
    return true;
  }
  return matchAliasTargets(specifier, config).length > 0;
}
