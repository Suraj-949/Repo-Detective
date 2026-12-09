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
    model: z.string().trim().min(1).max(200).optional(),
    temperature: z.number().min(0).max(2).optional(),
    maxTokens: z.number().int().min(64).max(8_192).optional(),
  })
  .strict();

export type SaveAiKeyInput = z.infer<typeof saveAiKeySchema>;
export type AiChatInput = z.infer<typeof aiChatSchema>;
