-- Per-user OpenRouter API keys. Only the encrypted envelope and a short hint
-- are persisted; the raw key is never stored.
CREATE TABLE "user_ai_credentials" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'openrouter',
    "keyCiphertext" TEXT NOT NULL,
    "keyHint" TEXT NOT NULL,
    "lastValidatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_ai_credentials_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "user_ai_credentials_userId_key"
ON "user_ai_credentials"("userId");
CREATE INDEX "user_ai_credentials_provider_idx"
ON "user_ai_credentials"("provider");

ALTER TABLE "user_ai_credentials"
ADD CONSTRAINT "user_ai_credentials_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
