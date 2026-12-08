import { HttpError } from "./http-error.js";

const OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPOSITORY_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;
const ALLOWED_HOSTS = new Set(["github.com", "www.github.com"]);

export interface GitHubRepositoryRef {
  owner: string;
  repo: string;
  fullName: string;
  normalizedUrl: string;
}

/**
 * Strictly validates a GitHub repository URL and normalizes it to
 * `https://github.com/{owner}/{repo}`.
 *
 * Accepts URLs with or without a scheme, plus an optional trailing slash and
 * `.git` suffix. Rejects deep links (`/tree/main`), credentials, other hosts,
 * IP addresses and malformed owner/repository names.
 */
export function parseGitHubRepositoryUrl(input: string): GitHubRepositoryRef {
  if (typeof input !== "string") {
    throw new HttpError(400, "INVALID_GITHUB_URL", "Repository URL must be a string.");
  }

  const raw = input.trim();

  if (raw.length === 0) {
    throw new HttpError(400, "INVALID_GITHUB_URL", "Repository URL is required.");
  }

  if (raw.length > 500) {
    throw new HttpError(400, "INVALID_GITHUB_URL", "Repository URL is too long.");
  }

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new HttpError(
      400,
      "INVALID_GITHUB_URL",
      "Repository URL is not a valid URL. Expected https://github.com/owner/repository.",
    );
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new HttpError(400, "INVALID_GITHUB_URL", "Repository URL must use http or https.");
  }

  if (parsed.username || parsed.password) {
    throw new HttpError(
      400,
      "INVALID_GITHUB_URL",
      "Repository URL must not contain credentials.",
    );
  }

  if (!ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new HttpError(
      400,
      "INVALID_GITHUB_URL",
      "Only github.com repository URLs are supported.",
    );
  }

  const segments = parsed.pathname.split("/").filter(Boolean);

  if (segments.length !== 2) {
    throw new HttpError(
      400,
      "INVALID_GITHUB_URL",
      "Repository URL must point to a repository root, e.g. https://github.com/owner/repository.",
    );
  }

  const owner = segments[0];
  const repoWithSuffix = segments[1];

  if (!owner || !repoWithSuffix) {
    throw new HttpError(400, "INVALID_GITHUB_URL", "Repository URL is missing owner or name.");
  }

  const repo = repoWithSuffix.toLowerCase().endsWith(".git")
    ? repoWithSuffix.slice(0, -4)
    : repoWithSuffix;

  if (!OWNER_PATTERN.test(owner)) {
    throw new HttpError(400, "INVALID_GITHUB_URL", "GitHub owner name is not valid.");
  }

  if (
    !REPOSITORY_PATTERN.test(repo) ||
    repo === "." ||
    repo === ".." ||
    repo.toLowerCase() === ".git"
  ) {
    throw new HttpError(400, "INVALID_GITHUB_URL", "GitHub repository name is not valid.");
  }

  return {
    owner,
    repo,
    fullName: `${owner}/${repo}`,
    normalizedUrl: `https://github.com/${owner}/${repo}`,
  };
}

/**
 * Rejects absolute paths, traversal segments, encoded traversal, backslashes
 * and NUL bytes. Returns the path unchanged when safe.
 *
 * The path is still verified against the database before any content is read,
 * so this is defence in depth rather than the only check.
 */
export function assertSafeRepositoryPath(input: string): string {
  if (typeof input !== "string") {
    throw new HttpError(400, "INVALID_FILE_PATH", "File path must be a string.");
  }

  const path = input;

  if (path.length === 0 || path.length > 1024) {
    throw new HttpError(400, "INVALID_FILE_PATH", "File path length is invalid.");
  }

  if (path !== path.trim()) {
    throw new HttpError(400, "INVALID_FILE_PATH", "File path must not have surrounding spaces.");
  }

  if (path.includes("\0") || path.includes("\\")) {
    throw new HttpError(400, "INVALID_FILE_PATH", "File path contains invalid characters.");
  }

  if (path.startsWith("/") || path.endsWith("/")) {
    throw new HttpError(400, "INVALID_FILE_PATH", "File path must be relative and not end with /.");
  }

  if (/%2e|%2f|%5c/i.test(path)) {
    throw new HttpError(400, "INVALID_FILE_PATH", "File path must not contain encoded separators.");
  }

  const segments = path.split("/");

  if (segments.some((segment) => segment.length === 0 || segment === "." || segment === "..")) {
    throw new HttpError(400, "INVALID_FILE_PATH", "File path contains an invalid segment.");
  }

  // Defense in depth: the normalized path must be identical to the input.
  const normalized = segments.join("/");

  if (normalized !== path) {
    throw new HttpError(400, "INVALID_FILE_PATH", "File path is not normalized.");
  }

  return path;
}
