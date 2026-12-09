import { createHash, randomBytes } from "node:crypto";
import { env } from "../config/env.js";
import { prisma } from "../config/database.js";
import { HttpError } from "../utils/http-error.js";
import {
  decryptGithubToken,
  encryptGithubToken,
} from "./github-token-crypto.service.js";

const STATE_TTL_MS = 10 * 60 * 1000;
const TOKEN_REFRESH_SKEW_MS = 60 * 1000;
const GITHUB_API_VERSION = "2022-11-28";
const USER_AGENT = "RepoDetective/1.0";
const pendingRefreshes = new Map<string, Promise<string>>();

export interface GithubAppUser {
  id: string;
  login: string;
  name: string | null;
  email: string | null;
  avatarUrl: string | null;
}

export interface GithubAccessibleRepository {
  githubId: string;
  name: string;
  fullName: string;
  description: string | null;
  url: string;
  defaultBranch: string | null;
  visibility: "PUBLIC" | "PRIVATE" | "INTERNAL";
  primaryLanguage: string | null;
  stars: number;
  forks: number;
  updatedAt: string;
  ownerLogin: string;
  ownerId: string;
}

export interface GithubRepositoryPage {
  repositories: GithubAccessibleRepository[];
  page: number;
  limit: number;
  hasNextPage: boolean;
}

interface TokenResponse {
  access_token?: unknown;
  expires_in?: unknown;
  refresh_token?: unknown;
  refresh_token_expires_in?: unknown;
  error?: unknown;
}

interface GithubUserResponse {
  id?: unknown;
  login?: unknown;
  name?: unknown;
  email?: unknown;
  avatar_url?: unknown;
}

interface GithubInstallationResponse {
  id?: unknown;
  account?: unknown;
  permissions?: unknown;
  suspended_at?: unknown;
}

interface GithubInstallationsPage {
  installations?: unknown;
  total_count?: unknown;
}

interface GithubRepoResponse {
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
  updated_at?: unknown;
  owner?: unknown;
}

function getGithubAppConfig() {
  if (
    !env.GITHUB_APP_CLIENT_ID ||
    !env.GITHUB_APP_CLIENT_SECRET ||
    !env.GITHUB_APP_SLUG
  ) {
    throw new HttpError(
      503,
      "GITHUB_APP_NOT_CONFIGURED",
      "GitHub App repository access is not configured on this server.",
    );
  }

  return {
    clientId: env.GITHUB_APP_CLIENT_ID,
    clientSecret: env.GITHUB_APP_CLIENT_SECRET,
    slug: env.GITHUB_APP_SLUG,
    callbackUrl: env.GITHUB_APP_CALLBACK_URL,
    setupUrl: env.GITHUB_APP_SETUP_URL,
  };
}

function hashState(state: string): string {
  return createHash("sha256").update(state).digest("hex");
}

async function createState(userId: string, flow: "USER_AUTHORIZATION" | "INSTALLATION") {
  const state = randomBytes(32).toString("base64url");
  await prisma.githubOAuthState.create({
    data: {
      userId,
      stateHash: hashState(state),
      flow,
      expiresAt: new Date(Date.now() + STATE_TTL_MS),
    },
  });
  return state;
}

async function consumeState(state: string, flow: "USER_AUTHORIZATION" | "INSTALLATION") {
  const storedState = await prisma.githubOAuthState.findUnique({
    where: { stateHash: hashState(state) },
  });
  if (!storedState || storedState.flow !== flow || storedState.expiresAt <= new Date()) {
    throw new HttpError(
      403,
      "GITHUB_APP_STATE_INVALID",
      "GitHub App authorization could not be verified. Please retry the connection.",
    );
  }

  const consumed = await prisma.githubOAuthState.deleteMany({
    where: {
      id: storedState.id,
      flow,
      expiresAt: { gt: new Date() },
    },
  });
  if (consumed.count !== 1) {
    throw new HttpError(
      403,
      "GITHUB_APP_STATE_INVALID",
      "GitHub App authorization state has already been used.",
    );
  }

  return storedState.userId;
}

export async function createGithubAppAuthorizationUrl(userId: string): Promise<string> {
  const config = getGithubAppConfig();
  const state = await createState(userId, "USER_AUTHORIZATION");
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.callbackUrl);
  url.searchParams.set("scope", "offline_access");
  url.searchParams.set("state", state);
  return url.toString();
}

export async function createGithubAppInstallUrl(userId: string): Promise<string> {
  const config = getGithubAppConfig();
  const state = await createState(userId, "INSTALLATION");
  const url = new URL(`https://github.com/apps/${encodeURIComponent(config.slug)}/installations/new`);
  url.searchParams.set("state", state);
  return url.toString();
}

async function githubRequest(
  path: string,
  accessToken: string,
  method: "GET" | "POST" = "GET",
  body?: Record<string, string>,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    env.GITHUB_REQUEST_TIMEOUT_MS,
  );
  let response: Response;

  try {
    response = await fetch(`${env.GITHUB_API_URL.replace(/\/+$/, "")}${path}`, {
      method,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${accessToken}`,
        "X-GitHub-Api-Version": GITHUB_API_VERSION,
        "User-Agent": USER_AGENT,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
      redirect: "error",
    });
  } catch {
    const timedOut = controller.signal.aborted;
    throw new HttpError(
      timedOut ? 504 : 502,
      timedOut ? "GITHUB_TIMEOUT" : "GITHUB_UNREACHABLE",
      timedOut
        ? "GitHub did not respond in time. Please retry."
        : "Could not reach GitHub. Check the server's network connection.",
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const remaining = response.headers.get("x-ratelimit-remaining");
    if (response.status === 429 || (response.status === 403 && remaining === "0")) {
      throw new HttpError(
        429,
        "GITHUB_RATE_LIMITED",
        "GitHub API rate limit exceeded. Please retry later.",
      );
    }

    if (response.status === 401) {
      throw new HttpError(
        401,
        "GITHUB_APP_AUTH_REVOKED",
        "GitHub App authorization has expired or been revoked. Reconnect the GitHub App.",
      );
    }

    if (response.status === 403) {
      throw new HttpError(
        403,
        "GITHUB_APP_PERMISSION_DENIED",
        "The GitHub App does not have permission to access this resource.",
      );
    }

    if (response.status === 404) {
      throw new HttpError(
        404,
        "GITHUB_REPOSITORY_ACCESS_REVOKED",
        "This repository is no longer available to the GitHub App.",
      );
    }

    throw new HttpError(
      response.status >= 500 ? 502 : response.status,
      "GITHUB_APP_REQUEST_FAILED",
      "GitHub could not complete the repository request.",
    );
  }

  return response;
}

async function githubRequestForUser(
  userId: string,
  accessToken: string,
  path: string,
): Promise<Response> {
  try {
    return await githubRequest(path, accessToken);
  } catch (error) {
    if (error instanceof HttpError && error.code === "GITHUB_APP_AUTH_REVOKED") {
      await disconnectGithubApp(userId);
      throw new HttpError(
        401,
        "GITHUB_APP_REAUTH_REQUIRED",
        "GitHub App authorization was revoked. Reconnect the GitHub App.",
      );
    }
    throw error;
  }
}

async function readJson<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new HttpError(
      502,
      "GITHUB_APP_INVALID_RESPONSE",
      "GitHub returned an invalid response.",
    );
  }
}

async function getGithubUser(accessToken: string): Promise<GithubAppUser> {
  const data = await readJson<GithubUserResponse>(
    await githubRequest("/user", accessToken),
  );
  if (
    (typeof data.id !== "number" && typeof data.id !== "string") ||
    typeof data.login !== "string"
  ) {
    throw new HttpError(
      502,
      "GITHUB_APP_INVALID_RESPONSE",
      "GitHub returned incomplete user information.",
    );
  }

  return {
    id: String(data.id),
    login: data.login,
    name: typeof data.name === "string" ? data.name : null,
    email: typeof data.email === "string" ? data.email : null,
    avatarUrl: typeof data.avatar_url === "string" ? data.avatar_url : null,
  };
}

async function exchangeAuthorizationCode(code: string): Promise<{
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: Date;
  refreshExpiresAt: Date;
}> {
  const config = getGithubAppConfig();
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    env.GITHUB_REQUEST_TIMEOUT_MS,
  );
  let response: Response;

  try {
    response = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        redirect_uri: config.callbackUrl,
      }),
      signal: controller.signal,
      redirect: "error",
    });
  } catch {
    throw new HttpError(
      controller.signal.aborted ? 504 : 502,
      "GITHUB_APP_AUTH_FAILED",
      "Could not exchange the GitHub App authorization code.",
    );
  } finally {
    clearTimeout(timeout);
  }

  const data = await readJson<TokenResponse>(response);
  if (
    !response.ok ||
    typeof data.access_token !== "string" ||
    typeof data.refresh_token !== "string" ||
    typeof data.expires_in !== "number" ||
    typeof data.refresh_token_expires_in !== "number"
  ) {
    throw new HttpError(
      401,
      "GITHUB_APP_AUTH_FAILED",
      "GitHub did not grant an expiring user authorization. Reconnect the GitHub App.",
    );
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    accessExpiresAt: new Date(Date.now() + data.expires_in * 1000),
    refreshExpiresAt: new Date(Date.now() + data.refresh_token_expires_in * 1000),
  };
}

async function refreshGithubTokens(userId: string, refreshToken: string) {
  const config = getGithubAppConfig();
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    env.GITHUB_REQUEST_TIMEOUT_MS,
  );
  let response: Response;

  try {
    response = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
      signal: controller.signal,
      redirect: "error",
    });
  } catch {
    throw new HttpError(
      controller.signal.aborted ? 504 : 502,
      "GITHUB_APP_REFRESH_UNAVAILABLE",
      "Could not refresh GitHub authorization. Please retry.",
    );
  } finally {
    clearTimeout(timeout);
  }

  const data = await readJson<TokenResponse>(response);
  if (
    !response.ok ||
    typeof data.access_token !== "string" ||
    typeof data.refresh_token !== "string" ||
    typeof data.expires_in !== "number" ||
    typeof data.refresh_token_expires_in !== "number"
  ) {
    if (response.status === 400 || response.status === 401) {
      await disconnectGithubApp(userId);
      throw new HttpError(
        401,
        "GITHUB_APP_REAUTH_REQUIRED",
        "GitHub App authorization expired. Reconnect the GitHub App.",
      );
    }

    throw new HttpError(
      502,
      "GITHUB_APP_REFRESH_FAILED",
      "GitHub could not refresh the App authorization. Please retry.",
    );
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    accessExpiresAt: new Date(Date.now() + data.expires_in * 1000),
    refreshExpiresAt: new Date(Date.now() + data.refresh_token_expires_in * 1000),
  };
}

export async function disconnectGithubApp(userId: string): Promise<void> {
  await prisma.$transaction([
    prisma.githubAppAuthorization.deleteMany({ where: { userId } }),
    prisma.userGithubInstallation.deleteMany({ where: { userId } }),
    prisma.repository.deleteMany({ where: { ownerUserId: userId } }),
    prisma.githubOAuthState.deleteMany({ where: { userId } }),
  ]);
}

async function storeGithubTokens(
  userId: string,
  tokens: {
    accessToken: string;
    refreshToken: string;
    accessExpiresAt: Date;
    refreshExpiresAt: Date;
  },
): Promise<void> {
  await prisma.githubAppAuthorization.upsert({
    where: { userId },
    create: {
      userId,
      accessTokenCiphertext: encryptGithubToken(userId, tokens.accessToken),
      refreshTokenCiphertext: encryptGithubToken(userId, tokens.refreshToken),
      accessTokenExpiresAt: tokens.accessExpiresAt,
      refreshTokenExpiresAt: tokens.refreshExpiresAt,
    },
    update: {
      accessTokenCiphertext: encryptGithubToken(userId, tokens.accessToken),
      refreshTokenCiphertext: encryptGithubToken(userId, tokens.refreshToken),
      accessTokenExpiresAt: tokens.accessExpiresAt,
      refreshTokenExpiresAt: tokens.refreshExpiresAt,
      connectedAt: new Date(),
    },
  });
}

export async function completeGithubAppAuthorization(
  code: string,
  state: string,
): Promise<string> {
  const userId = await consumeState(state, "USER_AUTHORIZATION");
  const tokens = await exchangeAuthorizationCode(code);
  const [githubUser, repoDetectiveUser] = await Promise.all([
    getGithubUser(tokens.accessToken),
    prisma.user.findUnique({ where: { id: userId }, select: { githubId: true } }),
  ]);

  if (!repoDetectiveUser || repoDetectiveUser.githubId !== githubUser.id) {
    throw new HttpError(
      403,
      "GITHUB_APP_ACCOUNT_MISMATCH",
      "Connect the GitHub App using the same GitHub account as your Repo Detective login.",
    );
  }

  await storeGithubTokens(userId, tokens);
  await syncUserInstallations(userId, tokens.accessToken);
  return userId;
}

export async function getFreshGithubAppToken(userId: string): Promise<string> {
  const pending = pendingRefreshes.get(userId);
  if (pending) {
    return pending;
  }

  const refreshPromise = (async () => {
    const authorization = await prisma.githubAppAuthorization.findUnique({
      where: { userId },
    });
    if (!authorization) {
      throw new HttpError(
        409,
        "GITHUB_APP_NOT_CONNECTED",
        "Connect your GitHub App to access repositories.",
      );
    }

    const currentToken = decryptGithubToken(userId, authorization.accessTokenCiphertext);
    const refresh = decryptGithubToken(userId, authorization.refreshTokenCiphertext);
    if (authorization.accessTokenExpiresAt.getTime() > Date.now() + TOKEN_REFRESH_SKEW_MS) {
      const needsRewrap =
        currentToken.keyId !== env.GITHUB_TOKEN_ENCRYPTION_ACTIVE_KEY_ID ||
        refresh.keyId !== env.GITHUB_TOKEN_ENCRYPTION_ACTIVE_KEY_ID;
      if (needsRewrap) {
        await prisma.githubAppAuthorization.updateMany({
          where: {
            id: authorization.id,
            accessTokenCiphertext: authorization.accessTokenCiphertext,
            refreshTokenCiphertext: authorization.refreshTokenCiphertext,
          },
          data: {
            accessTokenCiphertext: encryptGithubToken(userId, currentToken.token),
            refreshTokenCiphertext: encryptGithubToken(userId, refresh.token),
          },
        });
      }
      return currentToken.token;
    }

    if (authorization.refreshTokenExpiresAt <= new Date()) {
      await disconnectGithubApp(userId);
      throw new HttpError(
        401,
        "GITHUB_APP_REAUTH_REQUIRED",
        "GitHub App authorization expired. Reconnect the GitHub App.",
      );
    }

    const rotated = await refreshGithubTokens(userId, refresh.token);
    await storeGithubTokens(userId, rotated);
    return rotated.accessToken;
  })();

  pendingRefreshes.set(userId, refreshPromise);
  try {
    return await refreshPromise;
  } catch (error) {
    if (
      error instanceof HttpError &&
      error.code === "GITHUB_APP_AUTH_REVOKED"
    ) {
      await disconnectGithubApp(userId);
      throw new HttpError(
        401,
        "GITHUB_APP_REAUTH_REQUIRED",
        "GitHub App authorization was revoked. Reconnect the GitHub App.",
      );
    }
    throw error;
  } finally {
    pendingRefreshes.delete(userId);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringRecord(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const entries = Object.entries(value).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  );
  return Object.fromEntries(entries);
}

async function syncUserInstallations(userId: string, token: string): Promise<void> {
  const installations: Record<string, unknown>[] = [];
  let page = 1;
  let hasNextPage: boolean;

  do {
    const response = await githubRequestForUser(
      userId,
      token,
      `/user/installations?per_page=100&page=${page}`,
    );
    const data = await readJson<GithubInstallationsPage>(response);
    if (!Array.isArray(data.installations)) {
      throw new HttpError(
        502,
        "GITHUB_APP_INVALID_RESPONSE",
        "GitHub returned invalid installation information.",
      );
    }

    installations.push(...data.installations.filter(isRecord));
    hasNextPage = /<[^>]+>;\s*rel="next"/.test(response.headers.get("link") ?? "");
    page += 1;
  } while (hasNextPage);

  const linkedIds: string[] = [];

  for (const installation of installations) {
    const account = isRecord(installation.account) ? installation.account : null;
    if (
      (typeof installation.id !== "number" && typeof installation.id !== "string") ||
      !account ||
      (typeof account.id !== "number" && typeof account.id !== "string") ||
      typeof account.login !== "string" ||
      typeof account.type !== "string"
    ) {
      continue;
    }

    const installationId = String(installation.id);
    linkedIds.push(installationId);
    const permissions = stringRecord(installation.permissions);
    await prisma.githubInstallation.upsert({
      where: { installationId },
      create: {
        installationId,
        accountId: String(account.id),
        accountLogin: account.login,
        accountType: account.type,
        ...(permissions ? { permissions } : {}),
        suspendedAt:
          typeof installation.suspended_at === "string"
            ? new Date(installation.suspended_at)
            : null,
      },
      update: {
        accountId: String(account.id),
        accountLogin: account.login,
        accountType: account.type,
        ...(permissions ? { permissions } : {}),
        suspendedAt:
          typeof installation.suspended_at === "string"
            ? new Date(installation.suspended_at)
            : null,
      },
    });
    await prisma.userGithubInstallation.upsert({
      where: { userId_installationId: { userId, installationId } },
      create: { userId, installationId },
      update: {},
    });
  }

  await prisma.userGithubInstallation.deleteMany({
    where: {
      userId,
      ...(linkedIds.length > 0 ? { installationId: { notIn: linkedIds } } : {}),
    },
  });
}

export async function listGithubAppInstallations(userId: string) {
  const token = await getFreshGithubAppToken(userId);
  await syncUserInstallations(userId, token);
  const records = await prisma.userGithubInstallation.findMany({
    where: { userId },
    include: { installation: true },
    orderBy: { installation: { accountLogin: "asc" } },
  });

  return records.map(({ installation }) => ({
    installationId: installation.installationId,
    accountId: installation.accountId,
    accountLogin: installation.accountLogin,
    accountType: installation.accountType,
    suspended: installation.suspendedAt !== null,
    permissions: installation.permissions,
  }));
}

export async function completeGithubAppInstallation(
  installationId: string,
  state: string,
  setupAction = "install",
): Promise<string> {
  const userId = await consumeState(state, "INSTALLATION");
  if (setupAction === "request") {
    return userId;
  }

  const token = await getFreshGithubAppToken(userId);
  await syncUserInstallations(userId, token);

  const linked = await prisma.userGithubInstallation.findUnique({
    where: { userId_installationId: { userId, installationId } },
  });
  if (!linked) {
    throw new HttpError(
      403,
      "GITHUB_INSTALLATION_NOT_AVAILABLE",
      "This GitHub App installation is not available to the connected GitHub account.",
    );
  }

  return userId;
}

export async function getGithubAppConnectionStatus(userId: string) {
  const authorization = await prisma.githubAppAuthorization.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (!authorization) {
    return { connected: false, installed: false, installations: [] };
  }

  const installations = await listGithubAppInstallations(userId);
  return {
    connected: true,
    installed: installations.some((installation) => !installation.suspended),
    installations,
  };
}

function asRepository(raw: unknown): GithubAccessibleRepository | null {
  if (!isRecord(raw) || !isRecord(raw.owner)) {
    return null;
  }

  const owner = raw.owner;
  if (
    (typeof raw.id !== "number" && typeof raw.id !== "string") ||
    typeof raw.name !== "string" ||
    typeof raw.full_name !== "string" ||
    (typeof owner.id !== "number" && typeof owner.id !== "string") ||
    typeof owner.login !== "string"
  ) {
    return null;
  }

  const privateRepository = raw.private === true;
  const visibility =
    raw.visibility === "internal"
      ? "INTERNAL"
      : privateRepository
        ? "PRIVATE"
        : "PUBLIC";

  return {
    githubId: String(raw.id),
    name: raw.name,
    fullName: raw.full_name,
    description: typeof raw.description === "string" ? raw.description : null,
    url:
      typeof raw.html_url === "string"
        ? raw.html_url
        : `https://github.com/${raw.full_name}`,
    defaultBranch:
      typeof raw.default_branch === "string" ? raw.default_branch : null,
    visibility,
    primaryLanguage: typeof raw.language === "string" ? raw.language : null,
    stars: typeof raw.stargazers_count === "number" ? raw.stargazers_count : 0,
    forks: typeof raw.forks_count === "number" ? raw.forks_count : 0,
    updatedAt:
      typeof raw.updated_at === "string"
        ? raw.updated_at
        : new Date(0).toISOString(),
    ownerLogin: owner.login,
    ownerId: String(owner.id),
  };
}

export async function listGithubAccessibleRepositories(
  userId: string,
  page: number,
  limit: number,
): Promise<GithubRepositoryPage> {
  const token = await getFreshGithubAppToken(userId);
  const params = new URLSearchParams({
    affiliation: "owner,collaborator,organization_member",
    sort: "updated",
    direction: "desc",
    per_page: String(limit),
    page: String(page),
  });
  const response = await githubRequestForUser(
    userId,
    token,
    `/user/repos?${params.toString()}`,
  );
  const rawRepositories = await readJson<unknown>(response);
  if (!Array.isArray(rawRepositories)) {
    throw new HttpError(
      502,
      "GITHUB_APP_INVALID_RESPONSE",
      "GitHub returned invalid repository information.",
    );
  }

  const repositories = rawRepositories
    .map(asRepository)
    .filter((repository): repository is GithubAccessibleRepository => repository !== null);
  const linkHeader = response.headers.get("link") ?? "";
  const hasNextPage = /<[^>]+[?&]page=\d+[^>]*>;\s*rel="next"/.test(linkHeader);

  return { repositories, page, limit, hasNextPage };
}

export async function validateGithubRepositoryAccess(
  userId: string,
  owner: string,
  repository: string,
): Promise<string> {
  const token = await getFreshGithubAppToken(userId);
  const path = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}`;
  const response = await githubRequestForUser(userId, token, path);
  const data = await readJson<GithubRepoResponse>(response);
  if (typeof data.id !== "number" && typeof data.id !== "string") {
    throw new HttpError(
      502,
      "GITHUB_APP_INVALID_RESPONSE",
      "GitHub returned invalid repository metadata.",
    );
  }
  return String(data.id);
}

export async function getGithubAccessTokenForRepositoryRead(userId: string): Promise<string> {
  return getFreshGithubAppToken(userId);
}

export async function handleGithubAppAuthorizationRevoked(githubUserId: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { githubId: githubUserId },
    select: { id: true },
  });
  if (user) {
    await disconnectGithubApp(user.id);
  }
}

export async function handleGithubInstallationEvent(
  installationId: string,
  action: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const id = String(installationId);
  const installation = await prisma.githubInstallation.findUnique({
    where: { installationId: id },
    include: { users: { select: { userId: true } } },
  });

  if (action === "deleted") {
    if (installation) {
      await prisma.$transaction([
        prisma.repository.deleteMany({
          where: {
            ownerUserId: { in: installation.users.map((user) => user.userId) },
          },
        }),
        prisma.githubInstallation.delete({ where: { installationId: id } }),
      ]);
    }
    return;
  }

  const account = isRecord(payload.account) ? payload.account : null;
  if (
    !account ||
    (typeof account.id !== "number" && typeof account.id !== "string") ||
    typeof account.login !== "string" ||
    typeof account.type !== "string"
  ) {
    return;
  }

  const permissions = stringRecord(payload.permissions);
  const suspendedAt =
    action === "suspend" ? new Date() : action === "unsuspend" ? null : undefined;
  await prisma.githubInstallation.upsert({
    where: { installationId: id },
    create: {
      installationId: id,
      accountId: String(account.id),
      accountLogin: account.login,
      accountType: account.type,
      ...(permissions ? { permissions } : {}),
      suspendedAt: suspendedAt ?? null,
    },
    update: {
      accountId: String(account.id),
      accountLogin: account.login,
      accountType: account.type,
      ...(permissions ? { permissions } : {}),
      ...(suspendedAt !== undefined ? { suspendedAt } : {}),
    },
  });
}

export async function handleGithubInstallationRepositoriesEvent(
  installationId: string,
  action: string,
  payload: Record<string, unknown>,
): Promise<void> {
  if (action !== "removed") {
    return;
  }

  const installation = await prisma.githubInstallation.findUnique({
    where: { installationId },
    include: { users: { select: { userId: true } } },
  });
  if (!installation) {
    return;
  }

  const removedIds = Array.isArray(payload.repositories_removed)
    ? payload.repositories_removed
        .filter(isRecord)
        .map((repository) =>
          typeof repository.id === "number" || typeof repository.id === "string"
            ? String(repository.id)
            : null,
        )
        .filter((id): id is string => id !== null)
    : [];
  if (removedIds.length > 0) {
    await prisma.repository.deleteMany({
      where: {
        ownerUserId: { in: installation.users.map((user) => user.userId) },
        githubId: { in: removedIds },
      },
    });
  }
}
