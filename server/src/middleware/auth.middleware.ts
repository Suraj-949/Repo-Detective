import type { RequestHandler } from "express";
import { verifyAccessToken } from "../services/auth.service.js";
import { asyncHandler } from "../utils/async-handler.js";
import { HttpError } from "../utils/http-error.js";

declare global {
  namespace Express {
    interface Locals {
      auth?: {
        userId: string;
        login: string;
      };
    }
  }
}

export const requireAuth: RequestHandler = asyncHandler(async (_req, res, next) => {
  const authorization = _req.get("authorization");
  const match = authorization?.match(/^Bearer\s+([^\s]+)$/i);
  const token = match?.[1];
  if (!token) {
    throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
  }

  const claims = await verifyAccessToken(token);
  res.locals.auth = claims;
  next();
});
