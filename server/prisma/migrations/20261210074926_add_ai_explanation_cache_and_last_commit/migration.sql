-- AlterTable
ALTER TABLE "repositories" ADD COLUMN     "lastCommitAt" TIMESTAMP(3),
ADD COLUMN     "lastCommitAuthor" TEXT,
ADD COLUMN     "lastCommitMessage" TEXT,
ADD COLUMN     "lastCommitSha" TEXT;

-- CreateTable
CREATE TABLE "ai_explanations" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "repositoryId" UUID NOT NULL,
    "cacheKey" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "usedUserKey" BOOLEAN NOT NULL DEFAULT false,
    "promptTokens" INTEGER,
    "completionTokens" INTEGER,
    "totalTokens" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_explanations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_explanations_repositoryId_version_idx" ON "ai_explanations"("repositoryId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "ai_explanations_userId_repositoryId_cacheKey_key" ON "ai_explanations"("userId", "repositoryId", "cacheKey");

-- AddForeignKey
ALTER TABLE "ai_explanations" ADD CONSTRAINT "ai_explanations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_explanations" ADD CONSTRAINT "ai_explanations_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
