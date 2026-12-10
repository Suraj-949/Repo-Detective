import { Router } from "express";
import {
  getLatestCompletedAnalysisHandler,
  getRepositoryFileContentHandler,
  getRepositoryGraphHandler,
  getRepositoryOverviewHandler,
  getRepositoryTreeHandler,
  importRepositoryHandler,
  listRepositoriesHandler,
  listRepositoryAnalysesHandler,
  listRepositoryFilesHandler,
} from "../controllers/repository.controller.js";
import { asyncHandler } from "../utils/async-handler.js";
import { requireAuth } from "../middleware/auth.middleware.js";

const router = Router();

router.use(requireAuth);
router.post("/import", asyncHandler(importRepositoryHandler));
router.get("/", asyncHandler(listRepositoriesHandler));

router.get("/:id", asyncHandler(getRepositoryOverviewHandler));
router.get("/:id/tree", asyncHandler(getRepositoryTreeHandler));
router.get("/:id/files", asyncHandler(listRepositoryFilesHandler));
router.get("/:id/files/content", asyncHandler(getRepositoryFileContentHandler));
router.get("/:id/graph", asyncHandler(getRepositoryGraphHandler));
router.get("/:id/analyses", asyncHandler(listRepositoryAnalysesHandler));
router.get("/:id/analyses/latest", asyncHandler(getLatestCompletedAnalysisHandler));

export default router;
