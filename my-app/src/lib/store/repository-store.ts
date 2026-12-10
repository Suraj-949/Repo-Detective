"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface RepositoryStore {
  selectedRepositoryId: string | null;
  setSelectedRepositoryId: (repositoryId: string | null) => void;
  /**
   * One-shot handoff from the graph view to the Code Explorer. It is
   * intentionally not persisted: the file is only opened in the current tab.
   */
  pendingFilePath: string | null;
  setPendingFilePath: (path: string | null) => void;
}

export const useRepositoryStore = create<RepositoryStore>()(
  persist(
    (set) => ({
      selectedRepositoryId: null,
      setSelectedRepositoryId: (repositoryId) =>
        set({ selectedRepositoryId: repositoryId }),
      pendingFilePath: null,
      setPendingFilePath: (path) => set({ pendingFilePath: path }),
    }),
    {
      name: "repo-detective-selected-repository",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        selectedRepositoryId: state.selectedRepositoryId,
      }),
    },
  ),
);
