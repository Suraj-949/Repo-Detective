import "dotenv/config";
import { z } from "zod";

/**
 * Treat empty strings (common in .env files) as "not configured" for optional
 * variables, so an empty GITHUB_TOKEN does not break the server.
 */
const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().min(1).optional(),
);

const optionalJwtSecret = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().min(32, "JWT_ACCESS_SECRET must be at least 32 characters").optional(),
);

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
  GITHUB_TOKEN: optionalNonEmptyString,
  GITHUB_CLIENT_ID: optionalNonEmptyString,
  GITHUB_CLIENT_SECRET: optionalNonEmptyString,
  GITHUB_CALLBACK_URL: z.url().default("http://localhost:5000/api/auth/github/callback"),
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
