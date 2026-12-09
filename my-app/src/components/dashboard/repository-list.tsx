"use client";

import { FolderGit2 } from "lucide-react";
import type { GithubAccessibleRepository } from "@/lib/api/types";
import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";
import { RepositoryItem } from "./repository-item";

interface RepositoryListProps {
  repositories: GithubAccessibleRepository[];
  isLoading: boolean;
  isError: boolean;
  errorMessage: string;
  selectedRepositoryId: string | null;
  onSelect: (repository: GithubAccessibleRepository) => void;
  onRetry: () => void;
}

export function RepositoryList({
  repositories,
  isLoading,
  isError,
  errorMessage,
  selectedRepositoryId,
  onSelect,
  onRetry,
}: RepositoryListProps) {
  if (isLoading) {
    return (
      <div className="space-y-2 p-2">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="flex items-start gap-3 border border-transparent px-3 py-2.5"
          >
            <div className="mt-1 size-4 animate-pulse bg-border" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-2/3 animate-pulse bg-border" />
              <div className="h-2.5 w-4/5 animate-pulse bg-border/70" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (isError && repositories.length === 0) {
    return (
      <div className="p-2">
        <ErrorState
          title="Repositories unavailable"
          message={errorMessage}
          onRetry={onRetry}
          compact
        />
      </div>
    );
  }

  if (repositories.length === 0) {
    return (
      <div className="p-2">
        <EmptyState
          icon={FolderGit2}
          title="No repositories found"
          description="No repositories are currently accessible to this GitHub account."
          compact
        />
      </div>
    );
  }

  return (
    <ul className="space-y-0.5 px-2">
      {repositories.map((repository) => (
        <RepositoryItem
          key={repository.githubId}
          repository={repository}
          selected={selectedRepositoryId === repository.repositoryId}
          onSelect={onSelect}
        />
      ))}
    </ul>
  );
}
