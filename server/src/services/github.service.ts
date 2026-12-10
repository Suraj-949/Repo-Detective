import { env } from "../config/env.js";
import { HttpError } from "../utils/http-error.js";

const GITHUB_ACCEPT_JSON = "application/vnd.github+json";
const GITHUB_ACCEPT_RAW = "application/vnd.github.raw+json";
const GITHUB_API_VERSION = "2022-11-28";
const USER_AGENT = "RepoDetective/1.0";

export type GitHubVisibility = "PUBLIC" | "PRIVATE" | "INTERNAL";

export interface GitHubRepositoryMetadata {
  githubId: string;
  name: string;
  fullName: string;
  description: string | null;
  url: string;
  defaultBranch: string;
  visibility: GitHubVisibility;
  primaryLanguage: string | null;
  stars: number;
  forks: number;
  isPrivate: boolean;
  isArchived: boolean;
  isFork: boolean;
}

export interface GitHubCommitMetadata {
  sha: string;
  message: string | null;
  authorName: string | null;
  authorLogin: string | null;
  committedAt: string | null;
}

export interface GitHubTreeEntry {
  path: string;
  type: "blob" | "tree" | "commit";
  sha: string;
  size: number | null;
}

export interface GitHubTreeResult {
  treeSha: string;
  truncated: boolean;
  entries: GitHubTreeEntry[];
}

interface GitHubRepositoryApiResponse {
  id?: unknown;
  name?: unknown;
  full_name?: unknown;
  description?: unknown;
  html_url?: unknown;
  default_branch?: unknown;
  visibility?: unknown;
  private?: unknown;
  language?: unknown;
  stargazers_count?: unknown;
  forks_count?: unknown;
  archived?: unknown;
  fork?: unknown;
}

interface GitHubTreeApiResponse {
  sha?: unknown;
  truncated?: unknown;
  tree?: unknown;
}

interface GitHubTreeItemApiResponse {
  path?: unknown;
  type?: unknown;
  sha?: unknown;
  size?: unknown;
}

interface GitHubCommitApiResponse {
  sha?: unknown;
  commit?: unknown;
  author?: unknown;
}


// Builds the full API URL for a given path.
function buildApiUrl(path: string): string {
  return `${env.GITHUB_API_URL.replace(/\/+$/, "")}${path}`;
}


// Builds request headers using the explicit per-user GitHub App access token.
function buildHeaders(accept: string, accessToken: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: accept,
    "X-GitHub-Api-Version": GITHUB_API_VERSION,
    "User-Agent": USER_AGENT,
    Authorization: `Bearer ${accessToken}`,
  };

  return headers;
}


// Describes the rate limit status based on the API response.
function describeRateLimit(response: Response): string {
  const resetHeader = response.headers.get("x-ratelimit-reset");
  const retryAfterHeader = response.headers.get("retry-after");

  if (retryAfterHeader) {
    const seconds = Number(retryAfterHeader);
    if (Number.isFinite(seconds) && seconds > 0) {
      return `GitHub API rate limit exceeded. Try again in about ${Math.ceil(seconds / 60)} minute(s).`;
    }
  }

  if (resetHeader) {
    const resetEpochSeconds = Number(resetHeader);
    if (Number.isFinite(resetEpochSeconds) && resetEpochSeconds > 0) {
      const resetAt = new Date(resetEpochSeconds * 1000).toISOString();
      return `GitHub API rate limit exceeded. Try again after ${resetAt}.`;
    }
  }

  return "GitHub API rate limit exceeded. Please retry after the rate limit resets.";
}



// Converts a GitHub API response into a typed HttpError with appropriate status code and message.
function toGitHubHttpError(response: Response, notFoundCode: string, notFoundMessage: string): HttpError {
  const remaining = response.headers.get("x-ratelimit-remaining");
  const isRateLimited = response.status === 429 || (response.status === 403 && remaining === "0");

  if (isRateLimited) {
    return new HttpError(429, "GITHUB_RATE_LIMITED", describeRateLimit(response));
  }

  switch (response.status) {
    case 401:
      return new HttpError(
        502,
        "GITHUB_APP_AUTH_REVOKED",
        "GitHub App authorization is no longer valid. Reconnect the GitHub App.",
      );
    case 403:
      return new HttpError(
        403,
        "GITHUB_ACCESS_DENIED",
        "The connected GitHub App cannot access this repository.",
      );
    case 404:
      return new HttpError(404, notFoundCode, notFoundMessage);
    case 409:
      return new HttpError(
        422,
        "REPOSITORY_EMPTY",
        "The repository is empty or its default branch has no commits.",
      );
    case 422:
      return new HttpError(
        422,
        "GITHUB_REQUEST_REJECTED",
        "GitHub rejected the request for this repository.",
      );
    case 451:
      return new HttpError(451, "GITHUB_UNAVAILABLE_FOR_LEGAL_REASONS", "Repository is unavailable.");
    default:
      if (response.status >= 500) {
        return new HttpError(
          502,
          "GITHUB_UNAVAILABLE",
          "GitHub is currently unavailable. Please try again later.",
        );
      }
      return new HttpError(
        502,
        "GITHUB_REQUEST_FAILED",
        `GitHub request failed with status ${response.status}.`,
      );
  }
}




// Performs a fetch request to the GitHub API with a timeout and error handling for various failure scenarios.
async function githubFetch(
  path: string,
  accept: string,
  accessToken: string,
  notFoundCode: string,
  notFoundMessage: string,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.GITHUB_REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(buildApiUrl(path), {
      method: "GET",
      headers: buildHeaders(accept, accessToken),
      signal: controller.signal,
      redirect: "follow",
    });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new HttpError(504, "GITHUB_TIMEOUT", "GitHub did not respond in time. Please retry.");
    }
    throw new HttpError(
      502,
      "GITHUB_UNREACHABLE",
      "Could not reach the GitHub API. Check the server's network connection.",
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw toGitHubHttpError(response, notFoundCode, notFoundMessage);
  }

  return response;
}

async function readJson<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new HttpError(
      502,
      "GITHUB_INVALID_RESPONSE",
      "GitHub returned an unreadable response. Please retry.",
    );
  }
}



// Checks if a value is a record (an object with string keys).
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}





/**
 * Fetches repository metadata using the current user's GitHub App token.
 */
export async function getRepositoryMetadata(
  owner: string,
  repo: string,
  accessToken: string,
): Promise<GitHubRepositoryMetadata> {
  const response = await githubFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    GITHUB_ACCEPT_JSON,
    accessToken,
    "GITHUB_REPOSITORY_NOT_FOUND",
    "Repository not found or is no longer accessible to the connected GitHub App.",
  );

  const data = await readJson<GitHubRepositoryApiResponse>(response);

  if (!isRecord(data) || (typeof data.id !== "string" && typeof data.id !== "number")) {
    throw new HttpError(
      502,
      "GITHUB_INVALID_RESPONSE",
      "GitHub returned unexpected repository metadata.",
    );
  }

  const fullName = typeof data.full_name === "string" ? data.full_name : "";
  const name = typeof data.name === "string" ? data.name : "";

  if (!fullName || !name) {
    throw new HttpError(
      502,
      "GITHUB_INVALID_RESPONSE",
      "GitHub returned incomplete repository metadata.",
    );
  }

  const isPrivate = data.private === true;
  const visibilityRaw = typeof data.visibility === "string" ? data.visibility.toLowerCase() : "";
  const visibility: GitHubVisibility =
    visibilityRaw === "public"
      ? "PUBLIC"
      : visibilityRaw === "internal"
        ? "INTERNAL"
        : visibilityRaw === "private" || isPrivate
          ? "PRIVATE"
          : "PUBLIC";

  const defaultBranch =
    typeof data.default_branch === "string" && data.default_branch.length > 0
      ? data.default_branch
      : "main";

  return {
    githubId: String(data.id),
    name,
    fullName,
    description: typeof data.description === "string" ? data.description : null,
    url: typeof data.html_url === "string" ? data.html_url : `https://github.com/${fullName}`,
    defaultBranch,
    visibility,
    primaryLanguage: typeof data.language === "string" ? data.language : null,
    stars: typeof data.stargazers_count === "number" ? data.stargazers_count : 0,
    forks: typeof data.forks_count === "number" ? data.forks_count : 0,
    isPrivate,
    isArchived: data.archived === true,
    isFork: data.fork === true,
  };
}







/**
 * Fetches the latest commit on a branch. This is best-effort metadata for the
 * overview and cache invalidation; callers should tolerate a null result.
 */
export async function getLatestCommit(
  owner: string,
  repo: string,
  ref: string,
  accessToken: string,
): Promise<GitHubCommitMetadata | null> {
  const response = await fetch(
    buildApiUrl(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?sha=${encodeURIComponent(ref)}&per_page=1`,
    ),
    {
      method: "GET",
      headers: buildHeaders(GITHUB_ACCEPT_JSON, accessToken),
      redirect: "follow",
      signal: AbortSignal.timeout(env.GITHUB_REQUEST_TIMEOUT_MS),
    },
  ).catch(() => null);

  if (!response || !response.ok) {
    return null;
  }

  const data: unknown = await response.json().catch(() => null);
  const list = Array.isArray(data) ? data : [];
  const first = isRecord(list[0]) ? (list[0] as GitHubCommitApiResponse) : null;

  if (!first || typeof first.sha !== "string" || first.sha.length === 0) {
    return null;
  }

  const commit = isRecord(first.commit) ? first.commit : null;
  const author = isRecord(first.author) ? first.author : null;
  const commitAuthor = commit && isRecord(commit.author) ? commit.author : null;

  const message =
    commit && typeof commit.message === "string"
      ? commit.message.split(/\r?\n/)[0]?.trim() || null
      : null;
  const authorName =
    commitAuthor && typeof commitAuthor.name === "string" ? commitAuthor.name : null;
  const authorLogin = author && typeof author.login === "string" ? author.login : null;
  const committedAt =
    commitAuthor && typeof commitAuthor.date === "string" ? commitAuthor.date : null;

  return {
    sha: first.sha,
    message: message ? message.slice(0, 300) : null,
    authorName,
    authorLogin,
    committedAt,
  };
}

/**
 * Retrieves the full recursive file tree for a branch (or commit-ish ref).
 * GitHub may return `truncated: true` for very large trees; callers persist
 * the returned subset and record the truncation flag.
 */
export async function getRepositoryTree(
  owner: string,
  repo: string,
  ref: string,
  accessToken: string,
): Promise<GitHubTreeResult> {
  const response = await githubFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
    GITHUB_ACCEPT_JSON,
    accessToken,
    "GITHUB_TREE_NOT_FOUND",
    "The repository tree could not be found for its default branch.",
  );

  const data = await readJson<GitHubTreeApiResponse>(response);

  if (!isRecord(data) || !Array.isArray(data.tree)) {
    throw new HttpError(
      502,
      "GITHUB_INVALID_RESPONSE",
      "GitHub returned an unexpected repository tree response.",
    );
  }

  const entries: GitHubTreeEntry[] = [];

  for (const rawItem of data.tree) {
    if (!isRecord(rawItem)) {
      continue;
    }

    const item = rawItem as GitHubTreeItemApiResponse;
    const path = typeof item.path === "string" ? item.path : null;
    const type = item.type;

    if (!path || (type !== "blob" && type !== "tree" && type !== "commit")) {
      continue;
    }

    entries.push({
      path,
      type,
      sha: typeof item.sha === "string" ? item.sha : "",
      size:
        typeof item.size === "number" && Number.isFinite(item.size) && item.size >= 0
          ? item.size
          : null,
    });
  }

  return {
    treeSha: typeof data.sha === "string" ? data.sha : "",
    truncated: data.truncated === true,
    entries,
  };
}







/**
 * Downloads raw file bytes with a hard byte limit. A missing file or an
 * oversized file is surfaced to the caller as a typed HttpError so it can
 * decide whether to ignore it (manifests) or report it (user-facing content).
 */
export async function fetchFileContent(
  owner: string,
  repo: string,
  filePath: string,
  ref: string,
  accessToken: string,
  maxBytes: number,
): Promise<Buffer> {
  const encodedPath = filePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  const response = await githubFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`,
    GITHUB_ACCEPT_RAW,
    accessToken,
    "GITHUB_FILE_NOT_FOUND",
    "The file was not found in the repository at the analysed branch.",
  );

  const contentLength = response.headers.get("content-length");

  if (contentLength) {
    const declaredSize = Number(contentLength);
    if (Number.isFinite(declaredSize) && declaredSize > maxBytes) {
      throw new HttpError(
        422,
        "FILE_CONTENT_TOO_LARGE",
        `File exceeds the ${maxBytes}-byte content limit.`,
      );
    }
  }

  const arrayBuffer = await response.arrayBuffer();

  if (arrayBuffer.byteLength > maxBytes) {
    throw new HttpError(
      422,
      "FILE_CONTENT_TOO_LARGE",
      `File exceeds the ${maxBytes}-byte content limit.`,
    );
  }

  return Buffer.from(arrayBuffer);
}




/**
 * Best-effort text read used for small manifest files. Returns null for
 * missing/oversized files; rate-limit and network errors still throw so the
 * caller can decide whether detection should continue without manifests.
 */
export async function tryGetTextFile(
  owner: string,
  repo: string,
  filePath: string,
  ref: string,
  accessToken: string,
  maxBytes: number = env.MAX_MANIFEST_BYTES,
): Promise<string | null> {
  try {
    const buffer = await fetchFileContent(owner, repo, filePath, ref, accessToken, maxBytes);
    return buffer.toString("utf8");
  } catch (error) {
    if (
      error instanceof HttpError &&
      (error.code === "GITHUB_FILE_NOT_FOUND" || error.code === "FILE_CONTENT_TOO_LARGE")
    ) {
      return null;
    }
    throw error;
  }
}
