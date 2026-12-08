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
  getRepositoryOverview,
  getRepositoryTree,
  importRepository,
  listRepositories,
} from "@/lib/api/repositories";
import type { RepositoryListItem } from "@/lib/api/types";

export const REPOSITORY_PAGE_SIZE = 10;

export const repositoryKeys = {
  all: ["repositories"] as const,
  list: (limit: number) => ["repositories", "list", limit] as const,
  detail: (repositoryId: string) => ["repository", repositoryId] as const,
  tree: (repositoryId: string) => ["repository", repositoryId, "tree"] as const,
  health: ["health"] as const,
};

export function useRepositories() {
  const query = useInfiniteQuery({
    queryKey: repositoryKeys.list(REPOSITORY_PAGE_SIZE),
    queryFn: ({ pageParam }) =>
      listRepositories({ page: pageParam, limit: REPOSITORY_PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasNextPage ? lastPage.meta.page + 1 : undefined,
    staleTime: 30_000,
  });

  const repositories = useMemo<RepositoryListItem[]>(() => {
    const seen = new Set<string>();
    const items: RepositoryListItem[] = [];

    for (const page of query.data?.pages ?? []) {
      for (const repository of page.repositories) {
        if (seen.has(repository.id)) {
          continue;
        }
        seen.add(repository.id);
        items.push(repository);
      }
    }

    return items;
  }, [query.data]);

  const total = query.data?.pages[0]?.meta.total ?? repositories.length;

  return {
    ...query,
    repositories,
    total,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    isFetchNextPageError: query.isFetchNextPageError,
    fetchNextPage: query.fetchNextPage,
  };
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
        queryKey: repositoryKeys.detail(result.repository.id),
      });
      queryClient.invalidateQueries({
        queryKey: repositoryKeys.tree(result.repository.id),
      });
    },
  });
}
