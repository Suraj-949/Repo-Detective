"use client";

import { GithubIcon } from "@/components/common/github-icon";
import type { RepositoryListItem } from "@/lib/api/types";
import { formatRelativeTime } from "@/lib/format";

interface RepositoryItemProps {
  repository: RepositoryListItem;
  selected: boolean;
  onSelect: (repositoryId: string) => void;
}

export function RepositoryItem({
  repository,
  selected,
  onSelect,
}: RepositoryItemProps) {
  const lastUpdated =
    repository.analyses[0]?.analyzedAt ?? repository.updatedAt;

  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(repository.id)}
        aria-pressed={selected}
        className={`group flex w-full items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none ${
          selected
            ? "border-white/15 bg-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
            : "border-transparent hover:border-border/80 hover:bg-surface/80"
        }`}
      >
        <GithubIcon
          className={`mt-0.5 size-4 shrink-0 ${
            selected ? "text-foreground" : "text-muted group-hover:text-foreground"
          }`}
        />
        <span className="min-w-0 flex-1">
          <span
            className={`block truncate text-sm font-medium ${
              selected ? "text-foreground" : "text-foreground"
            }`}
          >
            {repository.name}
          </span>
          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
            <span className="truncate">{repository.fullName}</span>
            <span aria-hidden="true">·</span>
            <span className="shrink-0">{formatRelativeTime(lastUpdated)}</span>
          </span>
        </span>
      </button>
    </li>
  );
}
