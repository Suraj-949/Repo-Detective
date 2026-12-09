"use client";

import { useEffect } from "react";
import { useAuth } from "@/lib/auth/auth-provider";
import { useRepositoryStore } from "@/lib/store/repository-store";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import {
  useGithubAppStatus,
  useGithubRepositories,
} from "@/lib/hooks/use-repositories";

/**
 * Selects the first analyzed accessible repository without overriding the
 * user's current selection.
 */
export function RepositorySelectionSync() {
  const hydrated = useHydrated();
  const { status } = useAuth();
  const githubApp = useGithubAppStatus(status === "authenticated");
  const { repositories } = useGithubRepositories(
    status === "authenticated" &&
      Boolean(githubApp.data?.connected && githubApp.data.installed),
  );
  const selectedRepositoryId = useRepositoryStore(
    (state) => state.selectedRepositoryId,
  );
  const setSelectedRepositoryId = useRepositoryStore(
    (state) => state.setSelectedRepositoryId,
  );

  useEffect(() => {
    if (status === "unauthenticated" && selectedRepositoryId) {
      setSelectedRepositoryId(null);
    }
  }, [status, selectedRepositoryId, setSelectedRepositoryId]);

  useEffect(() => {
    if (!hydrated || selectedRepositoryId || repositories.length === 0) {
      return;
    }

    const firstAnalyzedRepository = repositories.find(
      (repository) => repository.repositoryId !== null,
    );
    if (firstAnalyzedRepository?.repositoryId) {
      setSelectedRepositoryId(firstAnalyzedRepository.repositoryId);
    }
  }, [
    hydrated,
    repositories,
    selectedRepositoryId,
    setSelectedRepositoryId,
  ]);

  return null;
}
