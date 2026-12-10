"use client";

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useMemo } from "react";
import {
  getHealth,
  getRepositoryFileContent,
  getRepositoryGraph,
  getRepositoryOverview,
  getRepositoryTree,
  importRepository,
  listRepositoryFiles,
  type ListRepositoryFilesOptions,
} from "@/lib/api/repositories";
import { getGithubAppConnectionStatus, listGithubRepositories } from "@/lib/api/github";
import type { GithubAccessibleRepository } from "@/lib/api/types";

export const REPOSITORY_PAGE_SIZE = 10;

export const repositoryKeys = {
  all: ["repositories"] as const,
  detail: (repositoryId: string) => ["repository", repositoryId] as const,
  tree: (repositoryId: string) => ["repository", repositoryId, "tree"] as const,
  graph: (repositoryId: string, includeTests: boolean) =>
    ["repository", repositoryId, "graph", includeTests ? "tests" : "no-tests"] as const,
  health: ["health"] as const,
};

export const githubAppKeys = {
  all: ["github-app"] as const,
  status: ["github-app", "status"] as const,
  repositories: ["github-app", "repositories", REPOSITORY_PAGE_SIZE] as const,
};

export function useGithubAppStatus(enabled: boolean) {
  return useQuery({
    queryKey: githubAppKeys.status,
    queryFn: getGithubAppConnectionStatus,
    enabled,
    retry: false,
    staleTime: 10_000,
  });
}

export function useGithubRepositories(enabled: boolean) {
  const query = useInfiniteQuery({
    queryKey: githubAppKeys.repositories,
    queryFn: ({ pageParam }) => listGithubRepositories(pageParam),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasNextPage ? lastPage.meta.page + 1 : undefined,
    enabled,
    staleTime: 10_000,
  });

  const repositories = useMemo<GithubAccessibleRepository[]>(() => {
    const seen = new Set<string>();
    const items: GithubAccessibleRepository[] = [];

    for (const page of query.data?.pages ?? []) {
      for (const repository of page.repositories) {
        if (seen.has(repository.githubId)) {
          continue;
        }
        seen.add(repository.githubId);
        items.push(repository);
      }
    }

    return items;
  }, [query.data]);

  return { ...query, repositories };
}

export function useRepositoryOverview(repositoryId: string | null) {
  return useQuery({
    queryKey: repositoryKeys.detail(repositoryId ?? "none"),
    queryFn: () => getRepositoryOverview(repositoryId as string),
    enabled: Boolean(repositoryId),
    refetchInterval: (query) => {
      const status = query.state.data?.latestAnalysisStatus;
      return status === "PENDING" || status === "PROCESSING" ? 3_000 : false;
    },
  });
}

export function useRepositoryTree(repositoryId: string | null) {
  return useQuery({
    queryKey: repositoryKeys.tree(repositoryId ?? "none"),
    queryFn: () => getRepositoryTree(repositoryId as string),
    enabled: Boolean(repositoryId),
  });
}

export function useRepositoryGraph(
  repositoryId: string | null,
  includeTests = true,
) {
  return useQuery({
    queryKey: repositoryKeys.graph(repositoryId ?? "none", includeTests),
    queryFn: () => getRepositoryGraph(repositoryId as string, { includeTests }),
    enabled: Boolean(repositoryId),
    // The server caches by commit/parser version, so refetching is cheap.
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useRepositoryFiles(
  repositoryId: string | null,
  options: ListRepositoryFilesOptions = {},
) {
  return useQuery({
    queryKey: [
      "repository",
      repositoryId ?? "none",
      "files",
      options.analysisId ?? "latest",
      options.type ?? "all",
      options.extension ?? "all",
      options.language ?? "all",
      options.search ?? "",
      options.directory ?? "",
      options.page ?? 1,
      options.limit ?? 50,
    ] as const,
    queryFn: () => listRepositoryFiles(repositoryId as string, options),
    enabled: Boolean(repositoryId),
    staleTime: 30_000,
  });
}

export function useRepositoryFileContent(
  repositoryId: string | null,
  path: string | null,
  analysisId?: string,
) {
  return useQuery({
    queryKey: [
      "repository",
      repositoryId ?? "none",
      "file-content",
      analysisId ?? "latest",
      path ?? "none",
    ] as const,
    queryFn: () =>
      getRepositoryFileContent(repositoryId as string, path as string, analysisId),
    enabled: Boolean(repositoryId && path),
    retry: false,
    staleTime: 5 * 60_000,
  });
}

export function useHealth() {
  return useQuery({
    queryKey: repositoryKeys.health,
    queryFn: getHealth,
    retry: 0,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
}

export function useImportRepository() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: importRepository,
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: repositoryKeys.all });
      queryClient.invalidateQueries({
        queryKey: githubAppKeys.repositories,
      });
      queryClient.invalidateQueries({
        queryKey: repositoryKeys.detail(result.repository.id),
      });
      queryClient.invalidateQueries({
        queryKey: repositoryKeys.tree(result.repository.id),
      });
    },
  });
}
