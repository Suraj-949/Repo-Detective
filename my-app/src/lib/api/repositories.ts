import { apiRequest } from "./client";
import type {
  HealthStatus,
  ImportRepositoryResult,
  RepositoryFileContent,
  RepositoryFileEntry,
  RepositoryFilesMeta,
  RepositoryFilesResponse,
  RepositoryGraphResponse,
  RepositoryOverview,
  RepositoryTreeResponse,
} from "./types";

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

export interface ListRepositoryFilesOptions {
  analysisId?: string;
  type?: "FILE" | "DIRECTORY";
  extension?: string;
  language?: string;
  search?: string;
  directory?: string;
  page?: number;
  limit?: number;
}

export async function listRepositoryFiles(
  repositoryId: string,
  options: ListRepositoryFilesOptions = {},
): Promise<RepositoryFilesResponse> {
  const response = await apiRequest<RepositoryFileEntry[]>({
    method: "GET",
    url: `/api/repositories/${encodeURIComponent(repositoryId)}/files`,
    params: {
      ...(options.analysisId ? { analysisId: options.analysisId } : {}),
      ...(options.type ? { type: options.type } : {}),
      ...(options.extension ? { extension: options.extension } : {}),
      ...(options.language ? { language: options.language } : {}),
      ...(options.search ? { search: options.search } : {}),
      ...(options.directory ? { directory: options.directory } : {}),
      ...(options.page ? { page: options.page } : {}),
      ...(options.limit ? { limit: options.limit } : {}),
    },
  });

  return {
    files: response.data,
    meta: response.meta as RepositoryFilesMeta,
  };
}

export async function getRepositoryFileContent(
  repositoryId: string,
  path: string,
  analysisId?: string,
): Promise<RepositoryFileContent> {
  const response = await apiRequest<RepositoryFileContent>({
    method: "GET",
    url: `/api/repositories/${encodeURIComponent(repositoryId)}/files/content`,
    params: {
      path,
      ...(analysisId ? { analysisId } : {}),
    },
    timeout: 60_000,
  });

  return response.data;
}

export interface GraphRequestOptions {
  analysisId?: string;
  includeTests?: boolean;
}

export async function getRepositoryGraph(
  repositoryId: string,
  options: GraphRequestOptions = {},
): Promise<RepositoryGraphResponse> {
  const response = await apiRequest<RepositoryGraphResponse>({
    method: "GET",
    url: `/api/repositories/${encodeURIComponent(repositoryId)}/graph`,
    params: {
      ...(options.analysisId ? { analysisId: options.analysisId } : {}),
      includeTests: options.includeTests ?? true,
    },
    // The first request hydrates missing file contents from GitHub and parses
    // every source file, so it can take noticeably longer than a plain read.
    timeout: 120_000,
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
