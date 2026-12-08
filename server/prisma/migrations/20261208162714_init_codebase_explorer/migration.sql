-- CreateEnum
CREATE TYPE "AnalysisStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "RepositoryVisibility" AS ENUM ('PUBLIC', 'PRIVATE', 'INTERNAL');

-- CreateEnum
CREATE TYPE "FileType" AS ENUM ('FILE', 'DIRECTORY');

-- CreateTable
CREATE TABLE "repositories" (
    "id" UUID NOT NULL,
    "githubId" TEXT,
    "name" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "description" TEXT,
    "url" TEXT NOT NULL,
    "defaultBranch" TEXT,
    "visibility" "RepositoryVisibility" NOT NULL DEFAULT 'PUBLIC',
    "primaryLanguage" TEXT,
    "stars" INTEGER NOT NULL DEFAULT 0,
    "forks" INTEGER NOT NULL DEFAULT 0,
    "totalFiles" INTEGER NOT NULL DEFAULT 0,
    "status" "AnalysisStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "repositories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repository_analyses" (
    "id" UUID NOT NULL,
    "repositoryId" UUID NOT NULL,
    "status" "AnalysisStatus" NOT NULL DEFAULT 'PENDING',
    "summary" TEXT,
    "techStack" JSONB,
    "languages" JSONB,
    "frameworkInfo" JSONB,
    "totalFiles" INTEGER NOT NULL DEFAULT 0,
    "totalDirectories" INTEGER NOT NULL DEFAULT 0,
    "analyzedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "repository_analyses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repository_files" (
    "id" UUID NOT NULL,
    "analysisId" UUID NOT NULL,
    "path" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "extension" TEXT,
    "type" "FileType" NOT NULL,
    "size" INTEGER,
    "language" TEXT,
    "content" TEXT,
    "isBinary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "repository_files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "repositories_githubId_key" ON "repositories"("githubId");

-- CreateIndex
CREATE UNIQUE INDEX "repositories_fullName_key" ON "repositories"("fullName");

-- CreateIndex
CREATE INDEX "repositories_status_idx" ON "repositories"("status");

-- CreateIndex
CREATE INDEX "repositories_primaryLanguage_idx" ON "repositories"("primaryLanguage");

-- CreateIndex
CREATE INDEX "repositories_updatedAt_idx" ON "repositories"("updatedAt");

-- CreateIndex
CREATE INDEX "repository_analyses_repositoryId_status_analyzedAt_idx" ON "repository_analyses"("repositoryId", "status", "analyzedAt");

-- CreateIndex
CREATE INDEX "repository_analyses_repositoryId_createdAt_idx" ON "repository_analyses"("repositoryId", "createdAt");

-- CreateIndex
CREATE INDEX "repository_files_analysisId_type_idx" ON "repository_files"("analysisId", "type");

-- CreateIndex
CREATE INDEX "repository_files_analysisId_extension_idx" ON "repository_files"("analysisId", "extension");

-- CreateIndex
CREATE INDEX "repository_files_path_idx" ON "repository_files"("path");

-- CreateIndex
CREATE UNIQUE INDEX "repository_files_analysisId_path_key" ON "repository_files"("analysisId", "path");

-- AddForeignKey
ALTER TABLE "repository_analyses" ADD CONSTRAINT "repository_analyses_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repository_files" ADD CONSTRAINT "repository_files_analysisId_fkey" FOREIGN KEY ("analysisId") REFERENCES "repository_analyses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
