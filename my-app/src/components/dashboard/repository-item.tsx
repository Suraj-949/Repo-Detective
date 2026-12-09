"use client";

import { GithubIcon } from "@/components/common/github-icon";
import type { GithubAccessibleRepository } from "@/lib/api/types";
import { formatRelativeTime } from "@/lib/format";

interface RepositoryItemProps {
  repository: GithubAccessibleRepository;
  selected: boolean;
  onSelect: (repository: GithubAccessibleRepository) => void;
}

export function RepositoryItem({
  repository,
  selected,
  onSelect,
}: RepositoryItemProps) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(repository)}
        aria-pressed={selected}
        className={`group flex w-full items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none ${
          selected
            ? "border-accent/60 bg-accent/[0.18]"
            : "border-transparent hover:border-accent/25 hover:bg-surface/80"
        }`}
      >
        <GithubIcon
          className={`mt-0.5 size-4 shrink-0 ${
            selected
              ? "text-accent-soft"
              : "text-muted group-hover:text-foreground"
          }`}
        />
        <span className="min-w-0 flex-1">
          <span
            className={`block truncate font-mono text-[13px] font-medium ${
              selected ? "text-foreground" : "text-foreground"
            }`}
          >
            {repository.name}
          </span>
          <span className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-muted">
            <span className="truncate">{repository.fullName}</span>
            <span aria-hidden="true">·</span>
            <span className="shrink-0">{formatRelativeTime(repository.updatedAt)}</span>
          </span>
          <span className="mt-1 block font-mono text-[10px] tracking-wide text-muted/80">
            {repository.visibility.toLowerCase()} repository
            <span aria-hidden="true"> · </span>
            <span className={repository.repositoryId ? "text-accent-soft/80" : ""}>
              {repository.repositoryId ? "Analyzed" : "Select to analyze"}
            </span>
          </span>
        </span>
      </button>
    </li>
  );
}
