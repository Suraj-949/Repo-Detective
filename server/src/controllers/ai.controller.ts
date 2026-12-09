import type { Request, Response } from "express";
import {
  chatWithAi,
  deleteUserApiKey,
  getAiSettings,
  saveUserApiKey,
} from "../services/ai.service.js";
import { HttpError } from "../utils/http-error.js";
import { aiChatSchema, saveAiKeySchema } from "../validators/ai.validator.js";

function currentUserId(res: Response): string {
  const userId = res.locals.auth?.userId;
  if (!userId) {
    throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
  }
  return userId;
}

export async function getAiSettingsHandler(_req: Request, res: Response): Promise<void> {
  const settings = await getAiSettings(currentUserId(res));
  res.status(200).json({ success: true, data: settings });
}

export async function saveAiKeyHandler(req: Request, res: Response): Promise<void> {
  const input = saveAiKeySchema.parse(req.body);
  const result = await saveUserApiKey(currentUserId(res), input);
  res.status(200).json({ success: true, data: result });
}

export async function deleteAiKeyHandler(_req: Request, res: Response): Promise<void> {
  const settings = await deleteUserApiKey(currentUserId(res));
  res.status(200).json({ success: true, data: settings });
}

export async function chatHandler(req: Request, res: Response): Promise<void> {
  const input = aiChatSchema.parse(req.body);
  const result = await chatWithAi(currentUserId(res), input);
  res.status(200).json({ success: true, data: result });
}
