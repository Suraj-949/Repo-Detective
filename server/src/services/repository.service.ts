import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { assertSafeRepositoryPath, parseGitHubRepositoryUrl } from "../utils/github-url.js";
import { HttpError, conflict, notFound } from "../utils/http-error.js";
import {
  disconnectGithubApp,
  getFreshGithubAppToken,
  listGithubAccessibleRepositories,
  validateGithubRepositoryAccess,
} from "./github-app.service.js";
import { looksBinary, detectContentLanguage } from "../utils/repository-file.js";
import { detectTechnologies, MANIFEST_FILES } from "./analysis.service.js";
import {
  fetchFileContent,
  getLatestCommit,
  getRepositoryMetadata,
  getRepositoryTree as getGitHubRepositoryTree,
  tryGetTextFile,
  type GitHubRepositoryMetadata,
} from "./github.service.js";
import {
  buildRepositoryTree,
  prepareTreeNodes,
  type PersistableTreeNode,
} from "./repository-tree.service.js";
import type {
  AnalysisHistoryQuery,
  FileContentQuery,
  ListFilesQuery,
  ListRepositoriesQuery,
  TreeQuery,
} from "../validators/repository.validator.js";

const FILE_INSERT_BATCH_SIZE = 500;
const ANALYSIS_ERROR_MAX_LENGTH = 1000;

/** Serializes concurrent imports of the same repository within this process. */
const activeImports = new Map<string, Promise<ImportRepositoryResult>>();

/** Prevents overlapping best-effort commit refreshes for one repository. */
const activeCommitSyncs = new Set<string>();

export interface ImportRepositoryResult {
  repository: {
    id: string;
    githubId: string | null;
    name: string;
    fullName: string;
    description: string | null;
    url: string;
    defaultBranch: string | null;
    visibility: string;
    primaryLanguage: string | null;
    stars: number;
    forks: number;
    totalFiles: number;
    status: string;
    createdAt: Date;
    updatedAt: Date;
  };
  analysis: {
    id: string;
    repositoryId: string;
    status: string;
    summary: string | null;
    techStack: Prisma.JsonValue;
    languages: Prisma.JsonValue;
    frameworkInfo: Prisma.JsonValue;
    totalFiles: number;
    totalDirectories: number;
    analyzedAt: Date | null;
    errorMessage: string | null;
    createdAt: Date;
    updatedAt: Date;
  };
  reusedRepository: boolean;
  tree: {
    files: number;
    directories: number;
    excluded: number;
    submodules: number;
    truncated: boolean;
  };
}

function toInputJson(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function sanitizeAnalysisError(error: unknown): string {
  if (error instanceof HttpError) {
    return `${error.code}: ${error.message}`.slice(0, ANALYSIS_ERROR_MAX_LENGTH);
  }
  return "Analysis failed due to an unexpected internal error.";
}

function isGithubRepositoryAccessLoss(error: unknown): boolean {
  return (
    error instanceof HttpError &&
    (error.code === "GITHUB_ACCESS_DENIED" ||
      error.code === "GITHUB_APP_PERMISSION_DENIED" ||
      error.code === "GITHUB_REPOSITORY_NOT_FOUND" ||
      error.code === "GITHUB_REPOSITORY_ACCESS_REVOKED")
  );
}

async function normalizeGithubAuthorizationError(
  userId: string,
  error: unknown,
): Promise<never> {
  if (
    error instanceof HttpError &&
    (error.code === "GITHUB_APP_AUTH_REVOKED" ||
      error.code === "GITHUB_AUTH_FAILED" ||
      error.code === "GITHUB_APP_REAUTH_REQUIRED")
  ) {
    await disconnectGithubApp(userId);
    throw new HttpError(
      401,
      "GITHUB_APP_REAUTH_REQUIRED",
      "GitHub App authorization was revoked. Reconnect the GitHub App.",
    );
  }
  throw error;
}

function paginationMeta(total: number, page: number, limit: number) {
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
}



// Loads the content of manifest files from a GitHub repository. 
// It attempts to fetch each manifest file specified in MANIFEST_FILES, and if successful, stores the content in a map. 
// If a manifest file is unavailable or if the GitHub API rate limit is reached, it records the unavailable files and handles errors gracefully.
async function loadManifestTexts(
  owner: string,
  repo: string,
  ref: string,
  filePaths: ReadonlySet<string>,
  accessToken: string,
): Promise<{ manifests: Map<string, string>; unavailable: string[] }> {
  const manifests = new Map<string, string>();
  const unavailable: string[] = [];
  let rateLimited = false;

  for (const manifestPath of MANIFEST_FILES) {
    if (!filePaths.has(manifestPath)) {
      continue;
    }

    if (rateLimited) {
      unavailable.push(manifestPath);
      continue;
    }

    try {
      const text = await tryGetTextFile(owner, repo, manifestPath, ref, accessToken);

      if (text === null) {
        unavailable.push(manifestPath);
      } else {
        manifests.set(manifestPath, text);
      }
    } catch (error) {
      // Detection is best-effort: a manifest failure must not fail the whole
      // import. A rate limit means the remaining manifest calls would fail too.
      if (error instanceof HttpError) {
        if (error.code === "GITHUB_RATE_LIMITED") {
          rateLimited = true;
          unavailable.push(manifestPath);
          continue;
        }
        if (
          error.code === "GITHUB_FILE_NOT_FOUND" ||
          error.code === "FILE_CONTENT_TOO_LARGE"
        ) {
          unavailable.push(manifestPath);
          continue;
        }
      }

      throw error;
    }
  }

  return { manifests, unavailable };
}



// Prepares the repository update data from GitHub metadata. 
// It extracts relevant fields from the GitHubRepositoryMetadata object and returns an object suitable for updating or creating a repository record in the database.
function repositoryUpdateData(metadata: GitHubRepositoryMetadata) {
  return {
    githubId: metadata.githubId,
    name: metadata.name,
    fullName: metadata.fullName,
    description: metadata.description,
    url: metadata.url,
    defaultBranch: metadata.defaultBranch,
    visibility: metadata.visibility,
    primaryLanguage: metadata.primaryLanguage,
    stars: metadata.stars,
    forks: metadata.forks,
  };
}



// Performs the actual import of a GitHub repository, including fetching metadata, 
// creating or updating the repository record, creating a new analysis record, fetching the repository tree, 
// preparing tree nodes, loading manifest texts, detecting technologies, and updating the repository and analysis records accordingly. 
// It handles errors gracefully and ensures that the repository and analysis statuses are updated appropriately in case of failures.
async function performImport(
  userId: string,
  accessToken: string,
  owner: string,
  repo: string,
  normalizedUrl: string,
): Promise<ImportRepositoryResult> {
  const metadata = await getRepositoryMetadata(owner, repo, accessToken);
  const latestCommit = await getLatestCommit(
    owner,
    repo,
    metadata.defaultBranch,
    accessToken,
  );

  const data = {
    ...repositoryUpdateData(metadata),
    url: metadata.url || normalizedUrl,
    ...(latestCommit
      ? {
          lastCommitSha: latestCommit.sha,
          lastCommitMessage: latestCommit.message,
          lastCommitAuthor: latestCommit.authorLogin ?? latestCommit.authorName,
          lastCommitAt: latestCommit.committedAt ? new Date(latestCommit.committedAt) : null,
          lastCommitSyncedAt: new Date(),
        }
      : {}),
  };

  let repository = await prisma.repository.findFirst({
    where: {
      ownerUserId: userId,
      OR: [
        { githubId: metadata.githubId },
        { fullName: { equals: metadata.fullName, mode: "insensitive" } },
      ],
    },
  });

  const reusedRepository = repository !== null;

  if (repository) {
    repository = await prisma.repository.update({
      where: { id: repository.id },
      data: { ...data, status: "PROCESSING" },
    });
  } else {
    try {
      repository = await prisma.repository.create({
        data: { ...data, ownerUserId: userId, status: "PROCESSING" },
      });
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }

      const existing = await prisma.repository.findFirst({
        where: {
          ownerUserId: userId,
          OR: [
            { githubId: metadata.githubId },
            { fullName: { equals: metadata.fullName, mode: "insensitive" } },
          ],
        },
      });

      if (!existing) {
        throw error;
      }

      repository = await prisma.repository.update({
        where: { id: existing.id },
        data: { ...data, status: "PROCESSING" },
      });
    }
  }

  const analysis = await prisma.repositoryAnalysis.create({
    data: {
      repositoryId: repository.id,
      status: "PROCESSING",
    },
  });


  // Fetch the repository tree from GitHub, 
  // prepare the nodes for persistence, and detect technologies based on the files and manifests. 
  // Update the repository and analysis records accordingly.
  try {
    const tree = await getGitHubRepositoryTree(
      owner,
      repo,
      metadata.defaultBranch,
      accessToken,
    );
    const prepared = prepareTreeNodes(tree.entries, env.MAX_TREE_NODES);
    const treeTruncated = tree.truncated || prepared.truncated;

    const filePaths = new Set(
      prepared.nodes.filter((node) => node.type === "FILE").map((node) => node.path),
    );

    const { manifests } = await loadManifestTexts(
      owner,
      repo,
      metadata.defaultBranch,
      filePaths,
      accessToken,
    );

    const rows = prepared.nodes.map((node: PersistableTreeNode) => ({
      analysisId: analysis.id,
      path: node.path,
      name: node.name,
      extension: node.extension,
      type: node.type,
      size: node.size,
      language: node.language,
      isBinary: node.isBinary,
    }));

    for (let index = 0; index < rows.length; index += FILE_INSERT_BATCH_SIZE) {
      await prisma.repositoryFile.createMany({
        data: rows.slice(index, index + FILE_INSERT_BATCH_SIZE),
        skipDuplicates: true,
      });
    }

    const totalFiles = prepared.nodes.filter((node) => node.type === "FILE").length;
    const totalDirectories = prepared.nodes.filter((node) => node.type === "DIRECTORY").length;

    const outcome = detectTechnologies({
      metadata,
      files: prepared.nodes,
      manifests,
      treeTruncated,
    });

    const completedAnalysis = await prisma.repositoryAnalysis.update({
      where: { id: analysis.id },
      data: {
        status: "COMPLETED",
        summary: outcome.summary,
        techStack: toInputJson(outcome.techStack),
        languages: toInputJson(outcome.languages),
        frameworkInfo: toInputJson(outcome.frameworkInfo),
        totalFiles,
        totalDirectories,
        analyzedAt: new Date(),
        errorMessage: null,
      },
    });

    const completedRepository = await prisma.repository.update({
      where: { id: repository.id },
      data: {
        ...repositoryUpdateData(metadata),
        totalFiles,
        status: "COMPLETED",
      },
    });

    return {
      repository: completedRepository,
      analysis: completedAnalysis,
      reusedRepository,
      tree: {
        files: totalFiles,
        directories: totalDirectories,
        excluded: prepared.excludedCount,
        submodules: prepared.submoduleCount,
        truncated: treeTruncated,
      },
    };
  } catch (error) {
    const errorMessage = sanitizeAnalysisError(error);

    await prisma.repositoryAnalysis
      .update({
        where: { id: analysis.id },
        data: { status: "FAILED", errorMessage },
      })
      .catch(() => undefined);

    await prisma.repository
      .update({ where: { id: repository.id }, data: { status: "FAILED" } })
      .catch(() => undefined);

    throw error;
  }
}

/**
 * Best-effort refresh of the repository's latest commit. It runs at most once
 * per configured interval, never overwrites valid metadata when GitHub fails,
 * and keeps the AI cache version aligned with the latest known commit.
 */
export async function refreshRepositoryCommitIfStale(
  userId: string,
  repositoryId: string,
): Promise<void> {
  if (activeCommitSyncs.has(repositoryId)) {
    return;
  }

  activeCommitSyncs.add(repositoryId);

  try {
    const repository = await prisma.repository.findFirst({
      where: { id: repositoryId, ownerUserId: userId },
      select: {
        fullName: true,
        defaultBranch: true,
        lastCommitSyncedAt: true,
      },
    });

    if (!repository) {
      return;
    }

    const lastSyncedAt = repository.lastCommitSyncedAt?.getTime() ?? 0;
    if (Date.now() - lastSyncedAt < env.REPOSITORY_COMMIT_SYNC_INTERVAL_MS) {
      return;
    }

    const [owner, repo] = repository.fullName.split("/");
    if (!owner || !repo) {
      return;
    }

    const accessToken = await getFreshGithubAppToken(userId);
    const latestCommit = await getLatestCommit(
      owner,
      repo,
      repository.defaultBranch ?? "main",
      accessToken,
    );

    if (!latestCommit) {
      // Record the attempt so a temporarily failing GitHub endpoint is not hit
      // on every overview request. Existing commit metadata is left untouched.
      await prisma.repository
        .update({
          where: { id: repositoryId },
          data: { lastCommitSyncedAt: new Date() },
        })
        .catch(() => undefined);
      return;
    }

    await prisma.repository.update({
      where: { id: repositoryId },
      data: {
        lastCommitSha: latestCommit.sha,
        lastCommitMessage: latestCommit.message,
        lastCommitAuthor: latestCommit.authorLogin ?? latestCommit.authorName,
        lastCommitAt: latestCommit.committedAt ? new Date(latestCommit.committedAt) : null,
        lastCommitSyncedAt: new Date(),
      },
    });
  } catch (error) {
    // Network failures, revoked tokens and rate limits must leave the existing
    // repository data usable.
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[repository-sync] commit refresh failed for ${repositoryId}: ${message}`);
  } finally {
    activeCommitSyncs.delete(repositoryId);
  }
}


/**
 * Imports (or re-imports) a GitHub repository available to the user and runs a fresh
 * deterministic analysis. Repository rows are reused; analyses are additive.
 */
export async function importRepository(
  userId: string,
  url: string,
): Promise<ImportRepositoryResult> {
  const ref = parseGitHubRepositoryUrl(url);
  const accessToken = await getFreshGithubAppToken(userId);
  const lockKey = `${userId}:${ref.fullName.toLowerCase()}`;

  if (activeImports.has(lockKey)) {
    throw conflict(
      "An import for this repository is already in progress. Please wait for it to finish.",
      "IMPORT_IN_PROGRESS",
    );
  }

  const promise = performImport(
    userId,
    accessToken,
    ref.owner,
    ref.repo,
    ref.normalizedUrl,
  );
  activeImports.set(lockKey, promise);

  try {
    return await promise;
  } catch (error) {
    if (isGithubRepositoryAccessLoss(error)) {
      await prisma.repository.deleteMany({
        where: {
          ownerUserId: userId,
          fullName: { equals: ref.fullName, mode: "insensitive" },
        },
      });
      throw notFound(
        "This repository is no longer accessible to the connected GitHub App.",
        "REPOSITORY_ACCESS_REVOKED",
      );
    }
    return normalizeGithubAuthorizationError(userId, error);
  } finally {
    activeImports.delete(lockKey);
  }
}

export async function listRepositories(userId: string, query: ListRepositoriesQuery) {
  const where: Prisma.RepositoryWhereInput = query.search
    ? {
        ownerUserId: userId,
        OR: [
          { fullName: { contains: query.search, mode: "insensitive" } },
          { description: { contains: query.search, mode: "insensitive" } },
          { primaryLanguage: { contains: query.search, mode: "insensitive" } },
        ],
      }
    : { ownerUserId: userId };

  const [total, repositories] = await Promise.all([
    prisma.repository.count({ where }),
    prisma.repository.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { fullName: "asc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: {
        id: true,
        githubId: true,
        name: true,
        fullName: true,
        description: true,
        url: true,
        defaultBranch: true,
        visibility: true,
        primaryLanguage: true,
        stars: true,
        forks: true,
        totalFiles: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        analyses: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            id: true,
            status: true,
            analyzedAt: true,
            createdAt: true,
            totalFiles: true,
            totalDirectories: true,
          },
        },
      },
    }),
  ]);

  const authorizedRepositories = [];
  for (const repository of repositories) {
    const [owner, name] = repository.fullName.split("/");
    if (!owner || !name || !repository.githubId) {
      await prisma.repository.deleteMany({
        where: { id: repository.id, ownerUserId: userId },
      });
      continue;
    }

    try {
      const liveGithubId = await validateGithubRepositoryAccess(userId, owner, name);
      if (liveGithubId === repository.githubId) {
        authorizedRepositories.push(repository);
        continue;
      }
    } catch (error) {
      if (
        error instanceof HttpError &&
        error.code !== "GITHUB_REPOSITORY_ACCESS_REVOKED" &&
        error.code !== "GITHUB_APP_PERMISSION_DENIED"
      ) {
        return normalizeGithubAuthorizationError(userId, error);
      }
    }

    await prisma.repository.deleteMany({
      where: { id: repository.id, ownerUserId: userId },
    });
  }

  return {
    repositories: authorizedRepositories,
    meta: paginationMeta(total, query.page, query.limit),
  };
}

export async function listUserAccessibleRepositories(
  userId: string,
  page: number,
  limit: number,
) {
  const githubPage = await listGithubAccessibleRepositories(userId, page, limit);
  const githubIds = githubPage.repositories.map((repository) => repository.githubId);
  const localRepositories =
    githubIds.length > 0
      ? await prisma.repository.findMany({
          where: { ownerUserId: userId, githubId: { in: githubIds } },
          select: {
            id: true,
            githubId: true,
            status: true,
            analyses: {
              orderBy: { createdAt: "desc" },
              take: 1,
              select: {
                id: true,
                status: true,
                analyzedAt: true,
                createdAt: true,
                totalFiles: true,
                totalDirectories: true,
              },
            },
          },
        })
      : [];
  const localByGithubId = new Map(
    localRepositories.map((repository) => [repository.githubId, repository]),
  );

  return {
    repositories: githubPage.repositories.map((repository) => {
      const local = localByGithubId.get(repository.githubId);
      return {
        ...repository,
        repositoryId: local?.id ?? null,
        status: local?.status ?? null,
        analyses: local?.analyses ?? [],
      };
    }),
    meta: {
      page: githubPage.page,
      limit: githubPage.limit,
      hasNextPage: githubPage.hasNextPage,
    },
  };
}

export interface ExplorerRepository {
  id: string;
  githubId: string | null;
  name: string;
  fullName: string;
  defaultBranch: string | null;
  lastCommitSha: string | null;
  lastCommitAt: Date | null;
}

/**
 * Resolves a repository the user is allowed to read and verifies the GitHub App
 * still grants access to it. Shared with the graph service.
 */
export async function getExplorerRepository(
  userId: string,
  repositoryId: string,
): Promise<ExplorerRepository> {
  const repository = await prisma.repository.findFirst({
    where: { id: repositoryId, ownerUserId: userId },
    select: {
      id: true,
      githubId: true,
      name: true,
      fullName: true,
      defaultBranch: true,
      lastCommitSha: true,
      lastCommitAt: true,
    },
  });

  if (!repository) {
    throw notFound("Repository not found.", "REPOSITORY_NOT_FOUND");
  }

  const [owner, name] = repository.fullName.split("/");
  if (!owner || !name) {
    throw new HttpError(500, "REPOSITORY_METADATA_INVALID", "Repository metadata is inconsistent.");
  }

  try {
    const liveGithubId = await validateGithubRepositoryAccess(userId, owner, name);
    if (repository.githubId !== liveGithubId) {
      await prisma.repository.deleteMany({
        where: { id: repository.id, ownerUserId: userId },
      });
      throw notFound("Repository access has changed. Import it again.", "REPOSITORY_ACCESS_REVOKED");
    }
  } catch (error) {
    if (
      error instanceof HttpError &&
      (error.code === "GITHUB_APP_AUTH_REVOKED" ||
        error.code === "GITHUB_APP_REAUTH_REQUIRED")
    ) {
      return normalizeGithubAuthorizationError(userId, error);
    }

    if (
      error instanceof HttpError &&
      (error.code === "GITHUB_ACCESS_DENIED" ||
        error.code === "GITHUB_REPOSITORY_NOT_FOUND" ||
        error.code === "GITHUB_APP_PERMISSION_DENIED" ||
        error.code === "GITHUB_REPOSITORY_ACCESS_REVOKED")
    ) {
      await prisma.repository.deleteMany({
        where: { id: repository.id, ownerUserId: userId },
      });
      throw notFound(
        "Repository access was removed from GitHub. Its cached analysis has been deleted.",
        "REPOSITORY_ACCESS_REVOKED",
      );
    }
    throw error;
  }

  return repository;
}

/**
 * Resolves the analysis snapshot to read, preferring an explicit id, then the
 * latest completed run. Shared with the graph service.
 */
export async function resolveReadableAnalysis(
  repositoryId: string,
  analysisId?: string,
): Promise<{ id: string; status: string; analyzedAt: Date | null }> {
  if (analysisId) {
    const analysis = await prisma.repositoryAnalysis.findFirst({
      where: { id: analysisId, repositoryId },
      select: { id: true, status: true, analyzedAt: true },
    });

    if (!analysis) {
      throw notFound("Analysis not found for this repository.", "ANALYSIS_NOT_FOUND");
    }

    if (analysis.status !== "COMPLETED") {
      throw conflict(
        `Analysis is not completed yet (current status: ${analysis.status}).`,
        "ANALYSIS_NOT_READY",
      );
    }

    return analysis;
  }

  const completed = await prisma.repositoryAnalysis.findFirst({
    where: { repositoryId, status: "COMPLETED" },
    orderBy: [{ analyzedAt: "desc" }, { createdAt: "desc" }],
    select: { id: true, status: true, analyzedAt: true },
  });

  if (completed) {
    return completed;
  }

  const active = await prisma.repositoryAnalysis.findFirst({
    where: { repositoryId, status: { in: ["PENDING", "PROCESSING"] } },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });

  if (active) {
    throw conflict(
      "The repository analysis is still in progress. Please retry shortly.",
      "ANALYSIS_IN_PROGRESS",
    );
  }

  throw notFound(
    "No completed analysis found for this repository. Import the repository again to create one.",
    "NO_COMPLETED_ANALYSIS",
  );
}

export async function getRepositoryOverview(userId: string, repositoryId: string) {
  await getExplorerRepository(userId, repositoryId);
  // Fire-and-forget: opening a repository refreshes its commit metadata at
  // most once per interval without delaying the overview response.
  void refreshRepositoryCommitIfStale(userId, repositoryId);
  const repository = await prisma.repository.findFirst({
    where: { id: repositoryId, ownerUserId: userId },
    include: {
      analyses: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          id: true,
          status: true,
          summary: true,
          totalFiles: true,
          totalDirectories: true,
          analyzedAt: true,
          errorMessage: true,
          createdAt: true,
        },
      },
      _count: { select: { analyses: true, } },
    },
  });

  if (!repository) {
    throw notFound("Repository not found.", "REPOSITORY_NOT_FOUND");
  }

  const latestCompleted = await prisma.repositoryAnalysis.findFirst({
    where: { repositoryId, status: "COMPLETED" },
    orderBy: [{ analyzedAt: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      status: true,
      summary: true,
      techStack: true,
      languages: true,
      frameworkInfo: true,
      totalFiles: true,
      totalDirectories: true,
      analyzedAt: true,
      createdAt: true,
    },
  });

  const latestAnalysis = repository.analyses[0] ?? null;
  const owner = repository.fullName.split("/")[0] ?? "";

  return {
    id: repository.id,
    name: repository.name,
    owner,
    fullName: repository.fullName,
    description: repository.description,
    url: repository.url,
    defaultBranch: repository.defaultBranch,
    visibility: repository.visibility,
    primaryLanguage: repository.primaryLanguage,
    stars: repository.stars,
    forks: repository.forks,
    fileCount: repository.totalFiles,
    status: repository.status,
    latestAnalysisStatus: latestAnalysis?.status ?? repository.status,
    technologies: latestCompleted?.techStack ?? [],
    languages: latestCompleted?.languages ?? [],
    frameworkInfo: latestCompleted?.frameworkInfo ?? null,
    latestAnalysis,
    latestCompletedAnalysis: latestCompleted,
    analysisCount: repository._count.analyses,
    createdAt: repository.createdAt,
    updatedAt: repository.updatedAt,
    lastCommit: repository.lastCommitSha
      ? {
          sha: repository.lastCommitSha,
          message: repository.lastCommitMessage,
          author: repository.lastCommitAuthor,
          committedAt: repository.lastCommitAt,
        }
      : null,
  };
}

export async function getRepositoryTree(
  userId: string,
  repositoryId: string,
  query: TreeQuery,
) {
  const repository = await getExplorerRepository(userId, repositoryId);
  const analysis = await resolveReadableAnalysis(repositoryId, query.analysisId);

  const rows = await prisma.repositoryFile.findMany({
    where: { analysisId: analysis.id },
    orderBy: { path: "asc" },
    select: {
      path: true,
      name: true,
      type: true,
      size: true,
      extension: true,
      language: true,
      isBinary: true,
    },
  });

  const { root, nodeCount } = buildRepositoryTree(
    rows.map((row) => ({ ...row, type: row.type })),
    repository.name,
    query.maxDepth,
  );

  const files = rows.filter((row) => row.type === "FILE").length;
  const directories = rows.filter((row) => row.type === "DIRECTORY").length;

  return {
    repository: {
      id: repository.id,
      name: repository.name,
      fullName: repository.fullName,
    },
    analysisId: analysis.id,
    tree: root,
    stats: {
      files,
      directories,
      nodeCount,
      maxDepth: query.maxDepth ?? null,
    },
  };
}

function normalizeDirectoryFilter(directory: string): string {
  const withoutTrailingSlash = directory.replace(/\/+$/, "");

  if (withoutTrailingSlash.length === 0) {
    return "";
  }

  return assertSafeRepositoryPath(withoutTrailingSlash);
}

export async function listRepositoryFiles(
  userId: string,
  repositoryId: string,
  query: ListFilesQuery,
) {
  const repository = await getExplorerRepository(userId, repositoryId);
  const analysis = await resolveReadableAnalysis(repositoryId, query.analysisId);

  const where: Prisma.RepositoryFileWhereInput = { analysisId: analysis.id };

  if (query.type) {
    where.type = query.type;
  }
  if (query.extension) {
    where.extension = query.extension;
  }
  if (query.language) {
    where.language = { equals: query.language, mode: "insensitive" };
  }
  if (query.search) {
    where.name = { contains: query.search, mode: "insensitive" };
  }
  if (query.directory) {
    const directory = normalizeDirectoryFilter(query.directory);
    if (directory.length > 0) {
      where.path = { startsWith: `${directory}/` };
    }
  }

  const [total, files] = await Promise.all([
    prisma.repositoryFile.count({ where }),
    prisma.repositoryFile.findMany({
      where,
      orderBy: { path: "asc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: {
        id: true,
        path: true,
        name: true,
        extension: true,
        type: true,
        size: true,
        language: true,
        isBinary: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
  ]);

  return {
    repository: {
      id: repository.id,
      name: repository.name,
      fullName: repository.fullName,
    },
    analysisId: analysis.id,
    files,
    meta: paginationMeta(total, query.page, query.limit),
  };
}

export async function getRepositoryFileContent(
  userId: string,
  repositoryId: string,
  query: FileContentQuery,
) {
  const repository = await getExplorerRepository(userId, repositoryId);
  const analysis = await resolveReadableAnalysis(repositoryId, query.analysisId);
  const path = assertSafeRepositoryPath(query.path);

  const file = await prisma.repositoryFile.findUnique({
    where: { analysisId_path: { analysisId: analysis.id, path } },
  });

  if (!file || file.type !== "FILE") {
    throw notFound("File not found in this analysis.", "FILE_NOT_FOUND");
  }

  const metadata = {
    id: file.id,
    path: file.path,
    name: file.name,
    extension: file.extension,
    type: file.type,
    size: file.size,
    language: file.language,
    isBinary: file.isBinary,
    updatedAt: file.updatedAt,
  };

  if (file.isBinary) {
    throw new HttpError(
      422,
      "BINARY_FILE_CONTENT",
      "Binary files are not stored or returned as text.",
      { file: metadata },
    );
  }

  if (file.content !== null) {
    return {
      file: metadata,
      content: file.content,
      encoding: "utf-8",
      source: "database" as const,
    };
  }

  if (file.size !== null && file.size > env.MAX_FILE_CONTENT_BYTES) {
    throw new HttpError(
      422,
      "FILE_CONTENT_TOO_LARGE",
      `File content is not stored because it exceeds the ${env.MAX_FILE_CONTENT_BYTES}-byte limit.`,
      { file: metadata },
    );
  }

  const [owner, repo] = repository.fullName.split("/");

  if (!owner || !repo) {
    throw new HttpError(500, "INTERNAL_ERROR", "Repository metadata is inconsistent.");
  }

  let buffer: Buffer;
  try {
    buffer = await fetchFileContent(
      owner,
      repo,
      path,
      repository.defaultBranch ?? "main",
      await getFreshGithubAppToken(userId),
      env.MAX_FILE_CONTENT_BYTES,
    );
  } catch (error) {
    if (isGithubRepositoryAccessLoss(error)) {
      await prisma.repository.deleteMany({
        where: { id: repository.id, ownerUserId: userId },
      });
      throw notFound(
        "Repository access was removed from GitHub. Its cached analysis has been deleted.",
        "REPOSITORY_ACCESS_REVOKED",
      );
    }
    return normalizeGithubAuthorizationError(userId, error);
  }

  if (looksBinary(buffer)) {
    await prisma.repositoryFile
      .update({ where: { id: file.id }, data: { isBinary: true } })
      .catch(() => undefined);

    throw new HttpError(
      422,
      "BINARY_FILE_CONTENT",
      "Binary files are not stored or returned as text.",
      { file: metadata },
    );
  }

  const content = buffer.toString("utf8");
  const language = file.language ?? detectContentLanguage(path, content);

  await prisma.repositoryFile.update({
    where: { id: file.id },
    data: { content, size: buffer.byteLength, language },
  });

  return {
    file: { ...metadata, size: buffer.byteLength, isBinary: false, language },
    content,
    encoding: "utf-8",
    source: "github" as const,
  };
}

export async function listRepositoryAnalyses(
  userId: string,
  repositoryId: string,
  query: AnalysisHistoryQuery,
) {
  const repository = await getExplorerRepository(userId, repositoryId);

  const where: Prisma.RepositoryAnalysisWhereInput = { repositoryId };

  if (query.status) {
    where.status = query.status;
  }

  const [total, analyses] = await Promise.all([
    prisma.repositoryAnalysis.count({ where }),
    prisma.repositoryAnalysis.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: {
        id: true,
        status: true,
        summary: true,
        techStack: true,
        languages: true,
        frameworkInfo: true,
        totalFiles: true,
        totalDirectories: true,
        analyzedAt: true,
        errorMessage: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { files: true } },
      },
    }),
  ]);

  return {
    repository: {
      id: repository.id,
      name: repository.name,
      fullName: repository.fullName,
    },
    analyses,
    meta: paginationMeta(total, query.page, query.limit),
  };
}

export async function getLatestCompletedAnalysis(userId: string, repositoryId: string) {
  const repository = await getExplorerRepository(userId, repositoryId);

  const analysis = await prisma.repositoryAnalysis.findFirst({
    where: { repositoryId, status: "COMPLETED" },
    orderBy: [{ analyzedAt: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      repositoryId: true,
      status: true,
      summary: true,
      techStack: true,
      languages: true,
      frameworkInfo: true,
      totalFiles: true,
      totalDirectories: true,
      analyzedAt: true,
      errorMessage: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { files: true } },
    },
  });

  if (!analysis) {
    throw notFound(
      "No completed analysis found for this repository.",
      "NO_COMPLETED_ANALYSIS",
    );
  }

  return {
    repository: {
      id: repository.id,
      name: repository.name,
      fullName: repository.fullName,
    },
    analysis,
  };
}
