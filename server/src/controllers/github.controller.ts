import type { Request, Response } from "express";
import { z } from "zod";
import { listUserAccessibleRepositories } from "../services/repository.service.js";
import { HttpError } from "../utils/http-error.js";

const repositoriesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
});

export async function listGithubRepositories(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = res.locals.auth?.userId;
  if (!userId) {
    throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
  }

  const { page } = repositoriesQuerySchema.parse(req.query);
  const result = await listUserAccessibleRepositories(userId, page, 10);
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({ success: true, data: result.repositories, meta: result.meta });
}
