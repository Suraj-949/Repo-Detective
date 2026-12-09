import { Router } from "express";
import {
  finishGithubSignIn,
  getCurrentUser,
  refreshAccessToken,
  signOut,
  startGithubSignIn,
} from "../controllers/auth.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";

const router = Router();

router.get("/github", startGithubSignIn);
router.get("/github/callback", asyncHandler(finishGithubSignIn));
router.post("/refresh", asyncHandler(refreshAccessToken));
router.post("/logout", asyncHandler(signOut));
router.get("/me", requireAuth, asyncHandler(getCurrentUser));

export default router;
