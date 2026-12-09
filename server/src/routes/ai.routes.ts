import { Router } from "express";
import {
  chatHandler,
  deleteAiKeyHandler,
  getAiSettingsHandler,
  saveAiKeyHandler,
} from "../controllers/ai.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";

const router = Router();

router.use(requireAuth);

router.get("/settings", asyncHandler(getAiSettingsHandler));
router.put("/key", asyncHandler(saveAiKeyHandler));
router.delete("/key", asyncHandler(deleteAiKeyHandler));
router.post("/chat", asyncHandler(chatHandler));

export default router;
