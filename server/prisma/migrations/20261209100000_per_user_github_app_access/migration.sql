CREATE TYPE "GithubOAuthFlow" AS ENUM ('USER_AUTHORIZATION', 'INSTALLATION');

DROP INDEX "repositories_githubId_key";
DROP INDEX "repositories_fullName_key";

ALTER TABLE "repositories"
ADD COLUMN "ownerUserId" UUID;

CREATE UNIQUE INDEX "repositories_ownerUserId_githubId_key"
ON "repositories"("ownerUserId", "githubId");
CREATE UNIQUE INDEX "repositories_ownerUserId_fullName_key"
ON "repositories"("ownerUserId", "fullName");
CREATE INDEX "repositories_ownerUserId_updatedAt_idx"
ON "repositories"("ownerUserId", "updatedAt");

ALTER TABLE "repositories"
ADD CONSTRAINT "repositories_ownerUserId_fkey"
FOREIGN KEY ("ownerUserId") REFERENCES "users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "github_app_authorizations" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "accessTokenCiphertext" TEXT NOT NULL,
    "refreshTokenCiphertext" TEXT NOT NULL,
    "accessTokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "refreshTokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastValidatedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "github_app_authorizations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "github_installations" (
    "installationId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "accountLogin" TEXT NOT NULL,
    "accountType" TEXT NOT NULL,
    "permissions" JSONB,
    "suspendedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "github_installations_pkey" PRIMARY KEY ("installationId")
);

CREATE TABLE "user_github_installations" (
    "userId" UUID NOT NULL,
    "installationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_github_installations_pkey" PRIMARY KEY ("userId", "installationId")
);

CREATE TABLE "github_oauth_states" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "stateHash" TEXT NOT NULL,
    "flow" "GithubOAuthFlow" NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "github_oauth_states_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "github_app_authorizations_userId_key"
ON "github_app_authorizations"("userId");
CREATE INDEX "github_installations_accountId_idx"
ON "github_installations"("accountId");
CREATE INDEX "user_github_installations_installationId_idx"
ON "user_github_installations"("installationId");
CREATE UNIQUE INDEX "github_oauth_states_stateHash_key"
ON "github_oauth_states"("stateHash");
CREATE INDEX "github_oauth_states_expiresAt_idx"
ON "github_oauth_states"("expiresAt");

ALTER TABLE "github_app_authorizations"
ADD CONSTRAINT "github_app_authorizations_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_github_installations"
ADD CONSTRAINT "user_github_installations_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_github_installations"
ADD CONSTRAINT "user_github_installations_installationId_fkey"
FOREIGN KEY ("installationId") REFERENCES "github_installations"("installationId")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "github_oauth_states"
ADD CONSTRAINT "github_oauth_states_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
