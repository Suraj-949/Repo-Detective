import { z } from "zod";

const paginationFields = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
};

export const importRepositorySchema = z
  .object({
    url: z.string().trim().min(1, "Repository URL is required.").max(500, "Repository URL is too long."),
  })
  .strict();

export const listRepositoriesQuerySchema = z.object({
  page: paginationFields.page,
  limit: paginationFields.limit,
  search: z.string().trim().min(1).max(200).optional(),
});

export const repositoryIdParamsSchema = z.object({
  id: z.uuid("Repository id must be a UUID."),
});

export const treeQuerySchema = z.object({
  analysisId: z.uuid("analysisId must be a UUID.").optional(),
  maxDepth: z.coerce.number().int().min(1).max(50).optional(),
});

export const listFilesQuerySchema = z.object({
  analysisId: z.uuid("analysisId must be a UUID.").optional(),
  type: z.enum(["FILE", "DIRECTORY"]).optional(),
  extension: z
    .string()
    .trim()
    .min(1)
    .max(20)
    .transform((value) => value.replace(/^\./, "").toLowerCase())
    .optional(),
  language: z.string().trim().min(1).max(60).optional(),
  search: z.string().trim().min(1).max(200).optional(),
  directory: z.string().trim().min(1).max(1024).optional(),
  page: paginationFields.page,
  limit: paginationFields.limit,
});

export const fileContentQuerySchema = z.object({
  path: z.string().min(1, "File path is required.").max(1024, "File path is too long."),
  analysisId: z.uuid("analysisId must be a UUID.").optional(),
});

export const graphQuerySchema = z.object({
  analysisId: z.uuid("analysisId must be a UUID.").optional(),
  includeTests: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
});

export const analysisHistoryQuerySchema = z.object({
  status: z.enum(["PENDING", "PROCESSING", "COMPLETED", "FAILED"]).optional(),
  page: paginationFields.page,
  limit: paginationFields.limit,
});

export type ImportRepositoryInput = z.infer<typeof importRepositorySchema>;
export type ListRepositoriesQuery = z.infer<typeof listRepositoriesQuerySchema>;
export type ListFilesQuery = z.infer<typeof listFilesQuerySchema>;
export type FileContentQuery = z.infer<typeof fileContentQuerySchema>;
export type AnalysisHistoryQuery = z.infer<typeof analysisHistoryQuerySchema>;
export type TreeQuery = z.infer<typeof treeQuerySchema>;
export type GraphQuery = z.infer<typeof graphQuerySchema>;
