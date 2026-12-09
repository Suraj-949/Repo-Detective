import { createHmac, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import { env } from "../config/env.js";
import {
  completeGithubAppAuthorization,
  completeGithubAppInstallation,
  createGithubAppAuthorizationUrl,
  createGithubAppInstallUrl,
  disconnectGithubApp,
  getGithubAppConnectionStatus,
  handleGithubAppAuthorizationRevoked,
  handleGithubInstallationEvent,
  handleGithubInstallationRepositoriesEvent,
} from "../services/github-app.service.js";
import { HttpError } from "../utils/http-error.js";

function currentUserId(res: Response): string {
  const userId = res.locals.auth?.userId;
  if (!userId) {
    throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
  }
  return userId;
}

function queryValue(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export async function beginGithubAppAuthorization(
  _req: Request,
  res: Response,
): Promise<void> {
  const authorizationUrl = await createGithubAppAuthorizationUrl(currentUserId(res));
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({ success: true, data: { authorizationUrl } });
}

export async function beginGithubAppInstallation(
  _req: Request,
  res: Response,
): Promise<void> {
  const installationUrl = await createGithubAppInstallUrl(currentUserId(res));
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({ success: true, data: { installationUrl } });
}

export async function finishGithubAppAuthorization(
  req: Request,
  res: Response,
): Promise<void> {
  const code = queryValue(req.query.code);
  const state = queryValue(req.query.state);
  if (!state) {
    throw new HttpError(400, "GITHUB_APP_STATE_MISSING", "GitHub did not return authorization state.");
  }
  if (req.query.error) {
    throw new HttpError(401, "GITHUB_APP_AUTH_DENIED", "GitHub App connection was not approved.");
  }
  if (!code) {
    throw new HttpError(400, "GITHUB_APP_CODE_MISSING", "GitHub did not return an authorization code.");
  }

  await completeGithubAppAuthorization(code, state);
  res.setHeader("Cache-Control", "no-store");
  res.redirect(303, `${env.AUTH_FRONTEND_URL}/?githubApp=connected`);
}

export async function finishGithubAppInstallation(
  req: Request,
  res: Response,
): Promise<void> {
  const installationId = queryValue(req.query.installation_id);
  const state = queryValue(req.query.state);
  const setupAction = queryValue(req.query.setup_action);
  if (!installationId || !state) {
    throw new HttpError(
      400,
      "GITHUB_INSTALLATION_CALLBACK_INVALID",
      "GitHub did not return the installation details.",
    );
  }
  await completeGithubAppInstallation(installationId, state, setupAction ?? "install");
  res.setHeader("Cache-Control", "no-store");
  res.redirect(
    303,
    setupAction === "request"
      ? `${env.AUTH_FRONTEND_URL}/?githubApp=installation-requested`
      : `${env.AUTH_FRONTEND_URL}/?githubApp=connected`,
  );
}

export async function getGithubAppStatus(
  _req: Request,
  res: Response,
): Promise<void> {
  const status = await getGithubAppConnectionStatus(currentUserId(res));
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({
    success: true,
    data: status,
  });
}

export async function disconnectGithubAppHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  await disconnectGithubApp(currentUserId(res));
  res.status(200).json({ success: true, data: { disconnected: true } });
}

function getRawBody(req: Request): Buffer {
  if (!Buffer.isBuffer(req.body)) {
    throw new HttpError(400, "WEBHOOK_BODY_INVALID", "GitHub webhook body is invalid.");
  }
  return req.body;
}

function verifyWebhookSignature(body: Buffer, signature: string | undefined): boolean {
  if (!env.GITHUB_APP_WEBHOOK_SECRET || !signature) {
    return false;
  }

  const expected = `sha256=${createHmac("sha256", env.GITHUB_APP_WEBHOOK_SECRET)
    .update(body)
    .digest("hex")}`;
  const expectedBytes = Buffer.from(expected);
  const receivedBytes = Buffer.from(signature);
  return (
    expectedBytes.length === receivedBytes.length &&
    timingSafeEqual(expectedBytes, receivedBytes)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function handleGithubAppWebhook(
  req: Request,
  res: Response,
): Promise<void> {
  const rawBody = getRawBody(req);
  if (!verifyWebhookSignature(rawBody, req.get("x-hub-signature-256"))) {
    throw new HttpError(403, "WEBHOOK_SIGNATURE_INVALID", "GitHub webhook signature is invalid.");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    throw new HttpError(400, "WEBHOOK_BODY_INVALID", "GitHub webhook body is invalid JSON.");
  }
  if (!isRecord(payload)) {
    throw new HttpError(400, "WEBHOOK_BODY_INVALID", "GitHub webhook payload is invalid.");
  }

  const event = req.get("x-github-event");
  const action = typeof payload.action === "string" ? payload.action : "";

  if (event === "github_app_authorization" && action === "revoked") {
    const sender = isRecord(payload.sender) ? payload.sender : null;
    if (sender && (typeof sender.id === "number" || typeof sender.id === "string")) {
      await handleGithubAppAuthorizationRevoked(String(sender.id));
    }
  } else if (event === "installation") {
    const installation = isRecord(payload.installation) ? payload.installation : null;
    if (
      installation &&
      (typeof installation.id === "number" || typeof installation.id === "string")
    ) {
      await handleGithubInstallationEvent(
        String(installation.id),
        action,
        { ...payload, ...installation },
      );
    }
  } else if (event === "installation_repositories") {
    const installation = isRecord(payload.installation) ? payload.installation : null;
    if (
      installation &&
      (typeof installation.id === "number" || typeof installation.id === "string")
    ) {
      await handleGithubInstallationRepositoriesEvent(
        String(installation.id),
        action,
        payload,
      );
    }
  }

  res.status(202).json({ success: true, data: { received: true } });
}
