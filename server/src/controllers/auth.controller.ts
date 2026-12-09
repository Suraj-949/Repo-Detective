import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import { env } from "../config/env.js";
import {
  createGithubAuthorizationUrl,
  ACCESS_TOKEN_TTL_SECONDS,
  getAuthenticatedUser,
  REFRESH_TOKEN_TTL_SECONDS,
  revokeRefreshToken,
  rotateRefreshToken,
  signInWithGithub,
} from "../services/auth.service.js";
import { HttpError } from "../utils/http-error.js";

const OAUTH_STATE_COOKIE = "repo_detective_oauth_state";
const REFRESH_TOKEN_COOKIE = "repo_detective_refresh";
const OAUTH_STATE_TTL_SECONDS = 10 * 60;

function isSecureCookie(): boolean {
  return env.NODE_ENV === "production" || env.AUTH_COOKIE_SAME_SITE === "none";
}

function serializeCookie(
  name: string,
  value: string,
  maxAgeSeconds: number,
  sameSite: "lax" | "strict" | "none" = env.AUTH_COOKIE_SAME_SITE,
): string {
  const attributes = [
    `${name}=${value}`,
    "Path=/",
    "HttpOnly",
    `SameSite=${sameSite.charAt(0).toUpperCase()}${sameSite.slice(1)}`,
    `Max-Age=${maxAgeSeconds}`,
  ];

  if (isSecureCookie()) {
    attributes.push("Secure");
  }

  return attributes.join("; ");
}

function setCookie(
  res: Response,
  name: string,
  value: string,
  maxAgeSeconds: number,
  sameSite?: "lax" | "strict" | "none",
): void {
  res.append("Set-Cookie", serializeCookie(name, value, maxAgeSeconds, sameSite));
}

function clearCookie(
  res: Response,
  name: string,
  sameSite: "lax" | "strict" | "none" = env.AUTH_COOKIE_SAME_SITE,
): void {
  const expiredCookie = serializeCookie(name, "", 0, sameSite);
  res.append("Set-Cookie", `${expiredCookie}; Expires=Thu, 01 Jan 1970 00:00:00 GMT`);
}

function readCookie(req: Request, name: string): string | null {
  const cookieHeader = req.get("cookie");
  if (!cookieHeader) {
    return null;
  }

  const prefix = `${name}=`;
  const cookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));

  return cookie ? cookie.slice(prefix.length) : null;
}

function requireTrustedOrigin(req: Request): void {
  const origin = req.get("origin");
  const allowedOrigins = env.CORS_ORIGIN.split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  if (!origin || !allowedOrigins.includes(origin)) {
    throw new HttpError(
      403,
      "AUTH_ORIGIN_DENIED",
      "This origin is not allowed to use the authentication endpoint.",
    );
  }
}

function queryString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function matchesOAuthState(cookieState: string | null, returnedState: string | null): boolean {
  if (
    !cookieState ||
    !returnedState ||
    !/^[a-f0-9]{64}$/i.test(cookieState) ||
    !/^[a-f0-9]{64}$/i.test(returnedState)
  ) {
    return false;
  }

  return timingSafeEqual(
    Buffer.from(cookieState, "hex"),
    Buffer.from(returnedState, "hex"),
  );
}

export function startGithubSignIn(_req: Request, res: Response): void {
  const state = randomBytes(32).toString("hex");
  const authorizationUrl = createGithubAuthorizationUrl(state);
  res.setHeader("Cache-Control", "no-store");
  setCookie(res, OAUTH_STATE_COOKIE, state, OAUTH_STATE_TTL_SECONDS, "lax");
  res.redirect(302, authorizationUrl);
}

export async function finishGithubSignIn(req: Request, res: Response): Promise<void> {
  res.setHeader("Cache-Control", "no-store");
  const code = queryString(req.query.code);
  const returnedState = queryString(req.query.state);
  const cookieState = readCookie(req, OAUTH_STATE_COOKIE);
  clearCookie(res, OAUTH_STATE_COOKIE, "lax");

  if (!matchesOAuthState(cookieState, returnedState)) {
    throw new HttpError(
      403,
      "INVALID_OAUTH_STATE",
      "GitHub sign-in could not be verified. Please try again.",
    );
  }

  if (req.query.error) {
    throw new HttpError(401, "GITHUB_OAUTH_DENIED", "GitHub sign-in was not completed.");
  }

  if (!code) {
    throw new HttpError(400, "GITHUB_OAUTH_CODE_MISSING", "GitHub did not return an authorization code.");
  }

  const tokens = await signInWithGithub(code);
  setCookie(res, REFRESH_TOKEN_COOKIE, tokens.refreshToken, REFRESH_TOKEN_TTL_SECONDS);
  res.redirect(303, env.AUTH_FRONTEND_URL);
}

export async function refreshAccessToken(req: Request, res: Response): Promise<void> {
  requireTrustedOrigin(req);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Pragma", "no-cache");
  const refreshToken = readCookie(req, REFRESH_TOKEN_COOKIE);

  if (!refreshToken) {
    clearCookie(res, REFRESH_TOKEN_COOKIE);
    throw new HttpError(401, "INVALID_REFRESH_TOKEN", "Your session has expired. Sign in again.");
  }

  try {
    const tokens = await rotateRefreshToken(refreshToken);
    setCookie(res, REFRESH_TOKEN_COOKIE, tokens.refreshToken, REFRESH_TOKEN_TTL_SECONDS);
    res.status(200).json({
      success: true,
      data: {
        accessToken: tokens.accessToken,
        tokenType: "Bearer",
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        user: tokens.user,
      },
    });
  } catch (error) {
    if (error instanceof HttpError && error.statusCode === 401) {
      clearCookie(res, REFRESH_TOKEN_COOKIE);
    }
    throw error;
  }
}

export async function signOut(req: Request, res: Response): Promise<void> {
  requireTrustedOrigin(req);
  res.setHeader("Cache-Control", "no-store");
  const refreshToken = readCookie(req, REFRESH_TOKEN_COOKIE);
  if (refreshToken) {
    await revokeRefreshToken(refreshToken);
  }

  clearCookie(res, REFRESH_TOKEN_COOKIE);
  res.status(200).json({ success: true, data: { loggedOut: true } });
}

export async function getCurrentUser(req: Request, res: Response): Promise<void> {
  const userId = res.locals.auth?.userId;
  if (!userId) {
    throw new HttpError(401, "INVALID_ACCESS_TOKEN", "Sign in to continue.");
  }

  const user = await getAuthenticatedUser(userId);
  res.status(200).json({ success: true, data: user });
}
