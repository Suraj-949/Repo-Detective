import { apiRequest } from "./client";
import type {
  HealthStatus,
  ImportRepositoryResult,
  PaginationMeta,
  RepositoryListItem,
  RepositoryOverview,
  RepositoryTreeResponse,
} from "./types";

export interface ListRepositoriesParams {
  page?: number;
  limit?: number;
  search?: string;
}

export async function listRepositories(
  params: ListRepositoriesParams = {},
): Promise<{ repositories: RepositoryListItem[]; meta: PaginationMeta }> {
  const response = await apiRequest<RepositoryListItem[]>({
    method: "GET",
    url: "/api/repositories",
    params: {
      page: params.page ?? 1,
      limit: params.limit ?? 10,
      ...(params.search ? { search: params.search } : {}),
    },
  });

  return {
    repositories: response.data,
    meta:
      response.meta ??
      ({
        page: params.page ?? 1,
        limit: params.limit ?? 10,
        total: response.data.length,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      } satisfies PaginationMeta),
  };
}

export async function importRepository(url: string): Promise<ImportRepositoryResult> {
  const response = await apiRequest<ImportRepositoryResult>({
    method: "POST",
    url: "/api/repositories/import",
    data: { url },
    // Imports run synchronously on the backend and can take a while.
    timeout: 180_000,
  });

  return response.data;
}

export async function getRepositoryOverview(
  repositoryId: string,
): Promise<RepositoryOverview> {
  const response = await apiRequest<RepositoryOverview>({
    method: "GET",
    url: `/api/repositories/${encodeURIComponent(repositoryId)}`,
  });

  return response.data;
}

export async function getRepositoryTree(
  repositoryId: string,
  options: { analysisId?: string; maxDepth?: number } = {},
): Promise<RepositoryTreeResponse> {
  const response = await apiRequest<RepositoryTreeResponse>({
    method: "GET",
    url: `/api/repositories/${encodeURIComponent(repositoryId)}/tree`,
    params: {
      ...(options.analysisId ? { analysisId: options.analysisId } : {}),
      ...(options.maxDepth ? { maxDepth: options.maxDepth } : {}),
    },
  });

  return response.data;
}

export async function getHealth(): Promise<HealthStatus> {
  const response = await apiRequest<HealthStatus>({
    method: "GET",
    url: "/api/health",
    timeout: 5_000,
  });

  return response.data;
}
