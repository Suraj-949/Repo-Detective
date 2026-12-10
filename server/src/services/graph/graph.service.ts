import type { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { env } from "../../config/env.js";
import { HttpError } from "../../utils/http-error.js";
import { getFreshGithubAppToken } from "../github-app.service.js";
import { fetchFileContent, tryGetTextFile } from "../github.service.js";
import {
  getExplorerRepository,
  resolveReadableAnalysis,
  type ExplorerRepository,
} from "../repository.service.js";
import { buildGraphCacheKey, computeRepositoryVersion } from "./graph-cache.service.js";
import { buildRepositoryGraph, isExcludedGraphPath, isTestFilePath } from "./graph-builder.service.js";
import {
  DEFAULT_RESOLUTION_CONFIG,
  parseModuleResolutionConfig,
  type ModuleResolutionConfig,
} from "./dependency-resolver.service.js";
import { isGraphSourcePath } from "./dependency-extractor.service.js";
import {
  DEFAULT_GRAPH_OPTIONS,
  GRAPH_PARSER_VERSION,
  GRAPH_SCHEMA_VERSION,
  type GraphOptions,
  type RepositoryGraph,
  type RepositoryGraphQuery,
  type RepositoryGraphResponse,
  type RepositoryGraphStats,
} from "./graph.types.js";

/**
 * Repository graph orchestration: authorisation, analysis selection, content
 * hydration, cache lookup/write and response assembly. Parsing and resolution
 * live in the pure services next door.
 */

/** Hard cap on analysed files so one giant repository cannot stall a request. */
const MAX_GRAPH_FILES = 800;

/** Hard cap on GitHub content downloads per build (already-stored text is free). */
const MAX_CONTENT_FETCHES = 300;

const CONTENT_FETCH_CONCURRENCY = 6;

const GRAPH_CACHE_RETENTION_DAYS = 14;

interface GraphFileRow {
  id: string;
  path: string;
  language: string | null;
  size: number | null;
  content: string | null;
}

interface GraphCachePayload extends RepositoryGraph {
  truncated: boolean;
  skippedFiles: number;
}

/** Indirection over GitHub reads so graph generation is testable without a network. */
export interface GraphDependencies {
  /** Source text for a repository file, or null when unavailable. */
  readFile: (path: string) => Promise<string | null>;
  /** Root tsconfig/jsconfig text, or null when absent. */
  readConfig: (path: string) => Promise<string | null>;
}

interface GraphComputationContext {
  repository: ExplorerRepository;
  analysis: { id: string; analyzedAt: Date | null };
  options: GraphOptions;
}

interface ResolvedGraphContext {
  repository: ExplorerRepository;
  analysisId: string;
  analyzedAt: Date | null;
  branch: string;
  repositoryVersion: string;
  options: GraphOptions;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readCachePayload(value: unknown): GraphCachePayload | null {
  if (!isRecord(value)) {
    return null;
  }
  const nodes = value["nodes"];
  const edges = value["edges"];
  const stats = value["stats"];
  if (!Array.isArray(nodes) || !Array.isArray(edges) || !isRecord(stats)) {
    return null;
  }
  return value as unknown as GraphCachePayload;
}

function toIso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function toResponse(
  payload: GraphCachePayload,
  context: ResolvedGraphContext,
  cacheStatus: "hit" | "generated",
  generatedAt: Date,
): RepositoryGraphResponse {
  return {
    nodes: payload.nodes,
    edges: payload.edges,
    stats: payload.stats as RepositoryGraphStats,
    truncated: payload.truncated,
    skippedFiles: payload.skippedFiles,
    repository: {
      id: context.repository.id,
      fullName: context.repository.fullName,
      branch: context.branch,
      defaultBranch: context.repository.defaultBranch,
      lastCommitSha: context.repository.lastCommitSha,
      lastCommitAt: toIso(context.repository.lastCommitAt),
    },
    analysisId: context.analysisId,
    analyzedAt: toIso(context.analyzedAt),
    version: context.repositoryVersion,
    parserVersion: GRAPH_PARSER_VERSION,
    schemaVersion: GRAPH_SCHEMA_VERSION,
    options: context.options,
    cacheStatus,
    generatedAt: generatedAt.toISOString(),
  };
}

/** Runs `worker` over `items` with a fixed maximum number in flight. */
async function mapWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) {
    return;
  }

  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = cursor;
      cursor += 1;
      const item = items[index];
      if (item === undefined) {
        return;
      }
      await worker(item);
    }
  });

  await Promise.all(workers);
}

/**
 * Reads compilerOptions.paths/baseUrl from the repository's root tsconfig or
 * jsconfig so aliased imports resolve. Invalid or missing config means "no
 * aliases" rather than an error.
 */
async function loadModuleResolution(
  readConfig: (path: string) => Promise<string | null>,
): Promise<ModuleResolutionConfig> {
  for (const configPath of ["tsconfig.json", "jsconfig.json"]) {
    const text = await readConfig(configPath);
    if (text && text.trim().length > 0) {
      return parseModuleResolutionConfig(text);
    }
  }
  return DEFAULT_RESOLUTION_CONFIG;
}

/**
 * Builds (or reuses) the graph for one analysis snapshot. Exported separately
 * from the HTTP-facing entry point so tests can supply deterministic file
 * contents instead of calling GitHub.
 */
export async function generateRepositoryGraph(
  context: GraphComputationContext,
  dependencies: GraphDependencies,
): Promise<RepositoryGraphResponse> {
  const { repository, analysis, options } = context;
  const branch = repository.defaultBranch ?? "main";
  const repositoryVersion = computeRepositoryVersion(repository.lastCommitSha, analysis.id);

  const cacheKey = buildGraphCacheKey({
    repositoryVersion,
    analysisId: analysis.id,
    parserVersion: GRAPH_PARSER_VERSION,
    schemaVersion: GRAPH_SCHEMA_VERSION,
    options,
  });

  const resolvedContext: ResolvedGraphContext = {
    repository,
    analysisId: analysis.id,
    analyzedAt: analysis.analyzedAt,
    branch,
    repositoryVersion,
    options,
  };

  const cached = await prisma.repositoryGraphCache.findUnique({
    where: { repositoryId_cacheKey: { repositoryId: repository.id, cacheKey } },
  });

  if (cached) {
    const payload = readCachePayload(cached.payload);
    if (payload) {
      void prisma.repositoryGraphCache
        .update({ where: { id: cached.id }, data: { lastAccessedAt: new Date() } })
        .catch(() => undefined);
      return toResponse(payload, resolvedContext, "hit", cached.generatedAt);
    }
  }

  const rows = await prisma.repositoryFile.findMany({
    where: { analysisId: analysis.id, type: "FILE", isBinary: false },
    orderBy: { path: "asc" },
    select: { id: true, path: true, language: true, size: true, content: true },
  });

  const includedRows = rows.filter(
    (row) =>
      isGraphSourcePath(row.path) &&
      !isExcludedGraphPath(row.path) &&
      (options.includeTests || !isTestFilePath(row.path)),
  );

  const limitedRows = includedRows.slice(0, MAX_GRAPH_FILES);
  const skippedFiles = includedRows.length - limitedRows.length;
  const truncated = skippedFiles > 0;

  const contentByPath = new Map<string, string>();
  const pendingFetch: GraphFileRow[] = [];

  for (const row of limitedRows) {
    if (row.content !== null) {
      contentByPath.set(row.path, row.content);
      continue;
    }
    if (row.size !== null && row.size > env.MAX_FILE_CONTENT_BYTES) {
      // Too large to store or download; the node still exists, imports unknown.
      continue;
    }
    pendingFetch.push(row);
  }

  const toFetch = pendingFetch.slice(0, MAX_CONTENT_FETCHES);

  await mapWithConcurrency(toFetch, CONTENT_FETCH_CONCURRENCY, async (row) => {
    const text = await dependencies.readFile(row.path);
    if (text === null) {
      return;
    }
    contentByPath.set(row.path, text);
    await prisma.repositoryFile
      .update({ where: { id: row.id }, data: { content: text, size: Buffer.byteLength(text, "utf8") } })
      .catch(() => undefined);
  });

  const resolution = await loadModuleResolution(dependencies.readConfig);

  const graph = buildRepositoryGraph({
    files: limitedRows.map((row) => ({
      path: row.path,
      language: row.language,
      size: row.size,
      content: contentByPath.get(row.path) ?? null,
    })),
    resolution,
    options,
  });

  const generatedAt = new Date();
  const payload: GraphCachePayload = { ...graph, truncated, skippedFiles };

  await prisma.repositoryGraphCache.upsert({
    where: { repositoryId_cacheKey: { repositoryId: repository.id, cacheKey } },
    create: {
      repositoryId: repository.id,
      analysisId: analysis.id,
      cacheKey,
      version: repositoryVersion,
      parserVersion: GRAPH_PARSER_VERSION,
      nodeCount: graph.nodes.length,
      edgeCount: graph.edges.length,
      payload: payload as unknown as Prisma.InputJsonValue,
      generatedAt,
      lastAccessedAt: generatedAt,
    },
    update: {
      nodeCount: graph.nodes.length,
      edgeCount: graph.edges.length,
      payload: payload as unknown as Prisma.InputJsonValue,
      generatedAt,
      lastAccessedAt: generatedAt,
    },
  });

  // Drop cache rows that have not been read within the retention window so the
  // table cannot grow unbounded across many commits.
  await prisma.repositoryGraphCache
    .deleteMany({
      where: {
        repositoryId: repository.id,
        lastAccessedAt: { lt: new Date(Date.now() - GRAPH_CACHE_RETENTION_DAYS * 86_400_000) },
      },
    })
    .catch(() => undefined);

  return toResponse(payload, resolvedContext, "generated", generatedAt);
}

/**
 * Authorises the request, resolves the analysis snapshot and delegates to the
 * graph generator using GitHub (with per-user App token) as the content source.
 */
export async function getRepositoryGraph(
  userId: string,
  repositoryId: string,
  query: RepositoryGraphQuery,
): Promise<RepositoryGraphResponse> {
  const repository = await getExplorerRepository(userId, repositoryId);
  const analysis = await resolveReadableAnalysis(repositoryId, query.analysisId);

  const options: GraphOptions = {
    includeTests: query.includeTests ?? DEFAULT_GRAPH_OPTIONS.includeTests,
  };

  const [owner, repo] = repository.fullName.split("/");
  if (!owner || !repo) {
    throw new HttpError(500, "REPOSITORY_METADATA_INVALID", "Repository metadata is inconsistent.");
  }

  const branch = repository.defaultBranch ?? "main";

  let tokenPromise: Promise<string> | null = null;
  const token = (): Promise<string> => {
    tokenPromise ??= getFreshGithubAppToken(userId);
    return tokenPromise;
  };

  const persistConfig = async (path: string, text: string): Promise<void> => {
    const row = await prisma.repositoryFile
      .findUnique({
        where: { analysisId_path: { analysisId: analysis.id, path } },
        select: { id: true },
      })
      .catch(() => null);
    if (row) {
      await prisma.repositoryFile
        .update({ where: { id: row.id }, data: { content: text } })
        .catch(() => undefined);
    }
  };

  const dependencies: GraphDependencies = {
    readFile: async (path) => {
      try {
        const buffer = await fetchFileContent(
          owner,
          repo,
          path,
          branch,
          await token(),
          env.MAX_FILE_CONTENT_BYTES,
        );
        return buffer.toString("utf8");
      } catch {
        // A single unreadable file must not fail the whole graph; the node is
        // reported through stats.filesWithoutContent instead.
        return null;
      }
    },
    readConfig: async (path) => {
      const stored = await prisma.repositoryFile
        .findUnique({
          where: { analysisId_path: { analysisId: analysis.id, path } },
          select: { content: true },
        })
        .catch(() => null);
      if (stored?.content) {
        return stored.content;
      }
      try {
        const text = await tryGetTextFile(owner, repo, path, branch, await token());
        if (text) {
          await persistConfig(path, text);
        }
        return text;
      } catch {
        return null;
      }
    },
  };

  return generateRepositoryGraph(
    { repository, analysis: { id: analysis.id, analyzedAt: analysis.analyzedAt }, options },
    dependencies,
  );
}
