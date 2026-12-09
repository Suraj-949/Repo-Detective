import { Router } from "express";
import { listGithubRepositories } from "../controllers/github.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";

const router = Router();

router.get("/repositories", requireAuth, asyncHandler(listGithubRepositories));

export default router;
