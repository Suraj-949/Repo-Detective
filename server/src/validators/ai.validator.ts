import { z } from "zod";

const apiKeySchema = z
  .string()
  .trim()
  .min(20, "OpenRouter API keys are at least 20 characters long.")
  .max(512, "OpenRouter API keys are at most 512 characters long.")
  .refine((value) => !/\s/.test(value), "The API key must not contain whitespace.");

export const saveAiKeySchema = z
  .object({
    apiKey: apiKeySchema,
  })
  .strict();

export const aiChatSchema = z
  .object({
    messages: z
      .array(
        z
          .object({
            role: z.enum(["user", "assistant"]),
            content: z.string().trim().min(1).max(20_000),
          })
          .strict(),
      )
      .min(1)
      .max(20),
    repositoryId: z.uuid("repositoryId must be a UUID.").optional(),
    /**
     * Optional source files the server may attach to the repository context.
     * Contents are read server-side, sensitive files are excluded, and the
     * total context is bounded by the AI context limits.
     */
    filePaths: z
      .array(z.string().trim().min(1).max(1024))
      .max(5, "At most 5 files can be attached to one AI request.")
      .optional(),
    model: z.string().trim().min(1).max(200).optional(),
    temperature: z.number().min(0).max(2).optional(),
    maxTokens: z.number().int().min(64).max(8_192).optional(),
    /**
     * Stable identifier for the intent of this request (for example
     * `file:src/app.ts:summary`). When provided with a repositoryId, the
     * server returns a previously generated answer instead of calling the AI
     * provider again for the same repository commit.
     */
    cacheKey: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

export type SaveAiKeyInput = z.infer<typeof saveAiKeySchema>;
export type AiChatInput = z.infer<typeof aiChatSchema>;
