import { Router } from "express";
import {
  beginGithubAppAuthorization,
  beginGithubAppInstallation,
  disconnectGithubAppHandler,
  finishGithubAppAuthorization,
  finishGithubAppInstallation,
  getGithubAppStatus,
  handleGithubAppWebhook,
} from "../controllers/github-app.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";

export const githubAppAuthRouter = Router();
githubAppAuthRouter.post("/connect", requireAuth, asyncHandler(beginGithubAppAuthorization));
githubAppAuthRouter.get("/callback", asyncHandler(finishGithubAppAuthorization));
githubAppAuthRouter.post("/install", requireAuth, asyncHandler(beginGithubAppInstallation));
githubAppAuthRouter.get("/setup", asyncHandler(finishGithubAppInstallation));
githubAppAuthRouter.get("/status", requireAuth, asyncHandler(getGithubAppStatus));
githubAppAuthRouter.delete("/connection", requireAuth, asyncHandler(disconnectGithubAppHandler));

export const githubAppWebhookRouter = Router();
githubAppWebhookRouter.post("/", asyncHandler(handleGithubAppWebhook));
