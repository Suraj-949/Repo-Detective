import "dotenv/config";
import { z } from "zod";

/** Treat empty strings in .env files as unconfigured optional variables. */
const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().min(1).optional(),
);

const optionalJwtSecret = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().min(32, "JWT_ACCESS_SECRET must be at least 32 characters").optional(),
);

const encryptionKeyRingSchema = z
  .preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().optional(),
  )
  .transform((value, context): Record<string, string> | undefined => {
    if (!value) {
      return undefined;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(value);
    } catch {
      context.addIssue({
        code: "custom",
        message: "GITHUB_TOKEN_ENCRYPTION_KEYS must be a JSON object of key IDs to base64 keys.",
      });
      return undefined;
    }

    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      context.addIssue({
        code: "custom",
        message: "GITHUB_TOKEN_ENCRYPTION_KEYS must be a JSON object.",
      });
      return undefined;
    }

    const keys: Record<string, string> = {};
    for (const [keyId, encodedKey] of Object.entries(parsed)) {
      if (!/^[A-Za-z0-9._-]{1,64}$/.test(keyId) || typeof encodedKey !== "string") {
        context.addIssue({
          code: "custom",
          message: "Encryption key IDs must be safe identifiers and key values must be strings.",
        });
        return undefined;
      }

      const decoded = Buffer.from(encodedKey, "base64");
      if (decoded.length !== 32 || decoded.toString("base64") !== encodedKey) {
        context.addIssue({
          code: "custom",
          message: `Encryption key ${keyId} must be a canonical base64-encoded 32-byte key.`,
        });
        return undefined;
      }
      keys[keyId] = encodedKey;
    }

    return keys;
  });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().max(65_535).default(5000),
  DATABASE_URL: z
    .string()
    .trim()
    .min(1, "DATABASE_URL is required")
    .refine(
      (value) => value.startsWith("postgresql://") || value.startsWith("postgres://"),
      "DATABASE_URL must be a PostgreSQL connection string",
    ),
  GITHUB_CLIENT_ID: optionalNonEmptyString,
  GITHUB_CLIENT_SECRET: optionalNonEmptyString,
  GITHUB_CALLBACK_URL: z.url().default("http://localhost:5000/api/auth/github/callback"),
  GITHUB_APP_CLIENT_ID: optionalNonEmptyString,
  GITHUB_APP_CLIENT_SECRET: optionalNonEmptyString,
  GITHUB_APP_SLUG: optionalNonEmptyString,
  GITHUB_APP_CALLBACK_URL: z.url().default("http://localhost:5000/api/auth/github-app/callback"),
  GITHUB_APP_SETUP_URL: z.url().default("http://localhost:5000/api/auth/github-app/setup"),
  GITHUB_APP_WEBHOOK_SECRET: optionalNonEmptyString,
  GITHUB_TOKEN_ENCRYPTION_KEYS: encryptionKeyRingSchema,
  GITHUB_TOKEN_ENCRYPTION_ACTIVE_KEY_ID: optionalNonEmptyString,
  JWT_ACCESS_SECRET: optionalJwtSecret,
  AUTH_FRONTEND_URL: z.url().default("http://localhost:3000"),
  AUTH_COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
  GITHUB_API_URL: z.url().default("https://api.github.com"),
  CORS_ORIGIN: z.string().trim().default("http://localhost:3000"),
  GITHUB_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
  MAX_TREE_NODES: z.coerce.number().int().positive().max(100_000).default(20_000),
  MAX_FILE_CONTENT_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .max(5 * 1024 * 1024)
    .default(256 * 1024),
  MAX_MANIFEST_BYTES: z.coerce.number().int().positive().max(1024 * 1024).default(128 * 1024),
  // OpenRouter-backed AI. The server key is optional: users may store their own
  // encrypted OpenRouter key instead.
  OPENROUTER_BASE_URL: z.url().default("https://openrouter.ai/api/v1"),
  OPENROUTER_API_KEY: optionalNonEmptyString,
  OPENROUTER_MODEL: optionalNonEmptyString,
  OPENROUTER_SITE_URL: z.url().default("http://localhost:3000"),
  OPENROUTER_APP_NAME: z.string().trim().min(1).max(100).default("Repo Detective"),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().max(120_000).default(60_000),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().positive().max(32_000).default(2_048),
  AI_MAX_CONTEXT_CHARS: z.coerce.number().int().positive().max(200_000).default(24_000),
  AI_MAX_REQUEST_CHARS: z.coerce.number().int().positive().max(200_000).default(60_000),
  // PostgreSQL-backed explanation cache. Retention is based on the last time an
  // entry was served, so frequently used explanations are not deleted.
  AI_CACHE_RETENTION_DAYS: z.coerce.number().int().positive().max(3_650).default(30),
  AI_CACHE_CLEANUP_INTERVAL_MS: z.coerce
    .number()
    .int()
    .positive()
    .min(60_000)
    .default(6 * 60 * 60 * 1000),
  AI_CACHE_LOCK_TTL_MS: z.coerce.number().int().positive().default(120_000),
  AI_CACHE_LOCK_WAIT_MS: z.coerce.number().int().positive().default(90_000),
  // Best-effort commit refresh used by the overview before AI cache validation.
  REPOSITORY_COMMIT_SYNC_INTERVAL_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(5 * 60 * 1000),
}).superRefine((configuration, context) => {
  const appConfigured = Boolean(
    configuration.GITHUB_APP_CLIENT_ID ||
      configuration.GITHUB_APP_CLIENT_SECRET ||
      configuration.GITHUB_APP_SLUG ||
      configuration.GITHUB_APP_WEBHOOK_SECRET ||
      configuration.GITHUB_TOKEN_ENCRYPTION_KEYS ||
      configuration.GITHUB_TOKEN_ENCRYPTION_ACTIVE_KEY_ID,
  );

  if (!appConfigured) {
    return;
  }

  const requiredAppSettings = [
    ["GITHUB_APP_CLIENT_ID", configuration.GITHUB_APP_CLIENT_ID],
    ["GITHUB_APP_CLIENT_SECRET", configuration.GITHUB_APP_CLIENT_SECRET],
    ["GITHUB_APP_SLUG", configuration.GITHUB_APP_SLUG],
    ["GITHUB_APP_WEBHOOK_SECRET", configuration.GITHUB_APP_WEBHOOK_SECRET],
    ["GITHUB_TOKEN_ENCRYPTION_KEYS", configuration.GITHUB_TOKEN_ENCRYPTION_KEYS],
    ["GITHUB_TOKEN_ENCRYPTION_ACTIVE_KEY_ID", configuration.GITHUB_TOKEN_ENCRYPTION_ACTIVE_KEY_ID],
  ] as const;

  for (const [key, value] of requiredAppSettings) {
    if (!value) {
      context.addIssue({
        code: "custom",
        path: [key],
        message: `${key} is required when configuring the GitHub App.`,
      });
    }
  }

  const activeKeyId = configuration.GITHUB_TOKEN_ENCRYPTION_ACTIVE_KEY_ID;
  if (
    activeKeyId &&
    configuration.GITHUB_TOKEN_ENCRYPTION_KEYS &&
    !configuration.GITHUB_TOKEN_ENCRYPTION_KEYS[activeKeyId]
  ) {
    context.addIssue({
      code: "custom",
      path: ["GITHUB_TOKEN_ENCRYPTION_ACTIVE_KEY_ID"],
      message: "The active encryption key ID must exist in GITHUB_TOKEN_ENCRYPTION_KEYS.",
    });
  }
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid environment configuration. ${details}`);
}

/**
 * Validated, typed environment configuration. Never log this object: it
 * contains the database connection string.
 */
export const env = parsed.data;

export type Env = typeof env;
