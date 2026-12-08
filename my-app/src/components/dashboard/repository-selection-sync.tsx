"use client";

import { useEffect } from "react";
import { useRepositoryStore } from "@/lib/store/repository-store";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useRepositories } from "@/lib/hooks/use-repositories";

/**
 * Selects the first repository once data is available, without overriding a
 * repository the user already selected or previously persisted.
 */
export function RepositorySelectionSync() {
  const hydrated = useHydrated();
  const { repositories } = useRepositories();
  const selectedRepositoryId = useRepositoryStore(
    (state) => state.selectedRepositoryId,
  );
  const setSelectedRepositoryId = useRepositoryStore(
    (state) => state.setSelectedRepositoryId,
  );

  useEffect(() => {
    if (!hydrated || selectedRepositoryId || repositories.length === 0) {
      return;
    }

    setSelectedRepositoryId(repositories[0].id);
  }, [
    hydrated,
    repositories,
    selectedRepositoryId,
    setSelectedRepositoryId,
  ]);

  return null;
}
