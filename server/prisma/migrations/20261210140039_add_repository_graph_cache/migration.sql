-- CreateTable
CREATE TABLE "repository_graph_caches" (
    "id" UUID NOT NULL,
    "repositoryId" UUID NOT NULL,
    "analysisId" UUID NOT NULL,
    "cacheKey" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "parserVersion" TEXT NOT NULL,
    "nodeCount" INTEGER NOT NULL,
    "edgeCount" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAccessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "repository_graph_caches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "repository_graph_caches_repositoryId_generatedAt_idx" ON "repository_graph_caches"("repositoryId", "generatedAt");

-- CreateIndex
CREATE INDEX "repository_graph_caches_analysisId_idx" ON "repository_graph_caches"("analysisId");

-- CreateIndex
CREATE UNIQUE INDEX "repository_graph_caches_repositoryId_cacheKey_key" ON "repository_graph_caches"("repositoryId", "cacheKey");

-- AddForeignKey
ALTER TABLE "repository_graph_caches" ADD CONSTRAINT "repository_graph_caches_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repository_graph_caches" ADD CONSTRAINT "repository_graph_caches_analysisId_fkey" FOREIGN KEY ("analysisId") REFERENCES "repository_analyses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
