-- AlterTable
ALTER TABLE "ai_explanations" ADD COLUMN     "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "lastAccessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "repositories" ADD COLUMN     "lastCommitSyncedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ai_explanation_locks" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "repositoryId" UUID NOT NULL,
    "cacheKey" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_explanation_locks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_explanation_locks_expiresAt_idx" ON "ai_explanation_locks"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "ai_explanation_locks_userId_repositoryId_cacheKey_version_key" ON "ai_explanation_locks"("userId", "repositoryId", "cacheKey", "version");

-- CreateIndex
CREATE INDEX "ai_explanations_lastAccessedAt_idx" ON "ai_explanations"("lastAccessedAt");

-- AddForeignKey
ALTER TABLE "ai_explanation_locks" ADD CONSTRAINT "ai_explanation_locks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_explanation_locks" ADD CONSTRAINT "ai_explanation_locks_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
