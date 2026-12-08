"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface RepositoryStore {
  selectedRepositoryId: string | null;
  setSelectedRepositoryId: (repositoryId: string | null) => void;
}

export const useRepositoryStore = create<RepositoryStore>()(
  persist(
    (set) => ({
      selectedRepositoryId: null,
      setSelectedRepositoryId: (repositoryId) =>
        set({ selectedRepositoryId: repositoryId }),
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
