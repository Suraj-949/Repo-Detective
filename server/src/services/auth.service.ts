import { createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { env } from "../config/env.js";
import { prisma } from "../config/database.js";
import { HttpError } from "../utils/http-error.js";

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;
const JWT_ISSUER = "repo-detective-api";
const JWT_AUDIENCE = "repo-detective-web";

export interface AuthUser {
  id: string;
  githubId: string;
  login: string;
  name: string | null;
  email: string | null;
  avatarUrl: string | null;
}

export interface AuthTokens {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
}

export interface AccessTokenClaims {
  userId: string;
  login: string;
}

interface GitHubOAuthTokenResponse {
  access_token?: unknown;
  error?: unknown;
}

interface GitHubUserResponse {
  id?: unknown;
  login?: unknown;
  name?: unknown;
  email?: unknown;
  avatar_url?: unknown;
}

function getJwtSecret(): Uint8Array {
  if (!env.JWT_ACCESS_SECRET) {
    throw new HttpError(
      503,
      "AUTH_NOT_CONFIGURED",
      "Authentication is not configured. Set JWT_ACCESS_SECRET.",
    );
  }

  return new TextEncoder().encode(env.JWT_ACCESS_SECRET);
}

export function getGithubOAuthConfig(): {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
} {
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET || !env.JWT_ACCESS_SECRET) {
    throw new HttpError(
      503,
      "AUTH_NOT_CONFIGURED",
      "GitHub authentication is not configured on this server.",
    );
  }

  return {
    clientId: env.GITHUB_CLIENT_ID,
    clientSecret: env.GITHUB_CLIENT_SECRET,
    callbackUrl: env.GITHUB_CALLBACK_URL,
  };
}

export function createGithubAuthorizationUrl(state: string): string {
  const config = getGithubOAuthConfig();
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.callbackUrl);
  url.searchParams.set("scope", "read:user");
  url.searchParams.set("state", state);
  return url.toString();
}

function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function createRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

async function createAccessToken(user: Pick<AuthUser, "id" | "login">): Promise<string> {
  return new SignJWT({ login: user.login })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(getJwtSecret());
}

function toAuthUser(user: AuthUser): AuthUser {
  return {
    id: user.id,
    githubId: user.githubId,
    login: user.login,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
  };
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    env.GITHUB_REQUEST_TIMEOUT_MS,
  );

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch {
    if (controller.signal.aborted) {
      throw new HttpError(
        504,
        "GITHUB_OAUTH_TIMEOUT",
        "GitHub authentication timed out. Please try again.",
      );
    }

    throw new HttpError(
      502,
      "GITHUB_OAUTH_UNAVAILABLE",
      "Could not reach GitHub to complete authentication.",
    );
  } finally {
    clearTimeout(timeout);
  }
}

async function readResponseJson<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new HttpError(
      502,
      "GITHUB_OAUTH_INVALID_RESPONSE",
      "GitHub returned an invalid authentication response.",
    );
  }
}

async function exchangeGithubCode(code: string): Promise<string> {
  const config = getGithubOAuthConfig();
  const response = await fetchWithTimeout("https://github.com/login/oauth/access_token", {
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
  });

  if (!response.ok) {
    throw new HttpError(
      502,
      "GITHUB_OAUTH_FAILED",
      "GitHub could not complete authentication. Please try again.",
    );
  }

  const data = await readResponseJson<GitHubOAuthTokenResponse>(response);
  if (typeof data.access_token !== "string" || data.access_token.length === 0) {
    throw new HttpError(
      401,
      "GITHUB_OAUTH_DENIED",
      "GitHub did not authorize this sign-in.",
    );
  }

  return data.access_token;
}

async function fetchGithubUser(accessToken: string): Promise<Omit<AuthUser, "id">> {
  const apiUrl = `${env.GITHUB_API_URL.replace(/\/+$/, "")}/user`;
  const response = await fetchWithTimeout(apiUrl, {
    method: "GET",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${accessToken}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "RepoDetective/1.0",
    },
  });

  if (response.status === 401 || response.status === 403) {
    throw new HttpError(
      401,
      "GITHUB_OAUTH_DENIED",
      "GitHub did not authorize this sign-in.",
    );
  }

  if (!response.ok) {
    throw new HttpError(
      502,
      "GITHUB_OAUTH_FAILED",
      "GitHub could not verify the authenticated account.",
    );
  }

  const data = await readResponseJson<GitHubUserResponse>(response);
  if (
    (typeof data.id !== "number" && typeof data.id !== "string") ||
    typeof data.login !== "string" ||
    data.login.length === 0
  ) {
    throw new HttpError(
      502,
      "GITHUB_OAUTH_INVALID_RESPONSE",
      "GitHub returned incomplete account information.",
    );
  }

  return {
    githubId: String(data.id),
    login: data.login,
    name: typeof data.name === "string" ? data.name : null,
    email: typeof data.email === "string" ? data.email : null,
    avatarUrl: typeof data.avatar_url === "string" ? data.avatar_url : null,
  };
}

async function issueTokens(user: AuthUser, refreshToken = createRefreshToken()): Promise<AuthTokens> {
  return {
    user: toAuthUser(user),
    accessToken: await createAccessToken(user),
    refreshToken,
  };
}

export async function signInWithGithub(code: string): Promise<AuthTokens> {
  const githubAccessToken = await exchangeGithubCode(code);
  const githubUser = await fetchGithubUser(githubAccessToken);

  const user = await prisma.user.upsert({
    where: { githubId: githubUser.githubId },
    create: {
      githubId: githubUser.githubId,
      login: githubUser.login,
      name: githubUser.name,
      email: githubUser.email,
      avatarUrl: githubUser.avatarUrl,
    },
    update: {
      login: githubUser.login,
      name: githubUser.name,
      email: githubUser.email,
      avatarUrl: githubUser.avatarUrl,
    },
  });
  const authUser: AuthUser = {
    id: user.id,
    githubId: user.githubId,
    login: user.login,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
  };
  const tokens = await issueTokens(authUser);

  await prisma.refreshSession.create({
    data: {
      userId: user.id,
      tokenHash: hashRefreshToken(tokens.refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
    },
  });

  return tokens;
}

export async function rotateRefreshToken(refreshToken: string): Promise<AuthTokens> {
  const now = new Date();
  const existingSession = await prisma.refreshSession.findUnique({
    where: { tokenHash: hashRefreshToken(refreshToken) },
  });

  if (
    !existingSession ||
    existingSession.revokedAt ||
    existingSession.expiresAt <= now
  ) {
    throw new HttpError(401, "INVALID_REFRESH_TOKEN", "Your session has expired. Sign in again.");
  }

  const user = await prisma.user.findUnique({
    where: { id: existingSession.userId },
  });
  if (!user) {
    throw new HttpError(401, "INVALID_REFRESH_TOKEN", "Your session has expired. Sign in again.");
  }

  const authUser: AuthUser = {
    id: user.id,
    githubId: user.githubId,
    login: user.login,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
  };
  const tokens = await issueTokens(authUser);
  const updateResult = await prisma.refreshSession.updateMany({
    where: {
      id: existingSession.id,
      tokenHash: hashRefreshToken(refreshToken),
      revokedAt: null,
      expiresAt: { gt: now },
    },
    data: {
      tokenHash: hashRefreshToken(tokens.refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
    },
  });

  if (updateResult.count !== 1) {
    throw new HttpError(401, "INVALID_REFRESH_TOKEN", "Your session has expired. Sign in again.");
  }

  return tokens;
}

export async function revokeRefreshToken(refreshToken: string): Promise<void> {
  await prisma.refreshSession.updateMany({
    where: {
      tokenHash: hashRefreshToken(refreshToken),
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });
}

export async function verifyAccessToken(token: string): Promise<AccessTokenClaims> {
  const secret = getJwtSecret();

  try {
    const { payload } = await jwtVerify(token, secret, {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      algorithms: ["HS256"],
    });

    if (typeof payload.sub !== "string" || typeof payload.login !== "string") {
      throw new Error("Missing required JWT claims.");
    }

    return { userId: payload.sub, login: payload.login };
  } catch {
    throw new HttpError(401, "INVALID_ACCESS_TOKEN", "Your access token is invalid or expired.");
  }
}

export async function getAuthenticatedUser(userId: string): Promise<AuthUser> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new HttpError(401, "INVALID_ACCESS_TOKEN", "Your account is no longer available.");
  }

  return {
    id: user.id,
    githubId: user.githubId,
    login: user.login,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
  };
}
