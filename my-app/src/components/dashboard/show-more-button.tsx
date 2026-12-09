"use client";

import { ChevronDown, Loader2, RotateCw } from "lucide-react";

interface ShowMoreButtonProps {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  errorMessage?: string | null;
  onShowMore: () => void;
}

export function ShowMoreButton({
  hasNextPage,
  isFetchingNextPage,
  errorMessage,
  onShowMore,
}: ShowMoreButtonProps) {
  if (!hasNextPage) {
    return null;
  }

  return (
    <div className="space-y-2 px-2 pt-2">
      {errorMessage ? (
        <div
          className="flex items-start gap-2 border border-red-500/30 bg-red-500/5 px-2.5 py-2 text-xs text-red-300"
          role="alert"
        >
          <RotateCw
            className="mt-0.5 size-3 shrink-0"
            aria-hidden="true"
          />
          <span className="text-[11px] text-red-300">{errorMessage}</span>
        </div>
      ) : null}

      <button
        type="button"
        onClick={onShowMore}
        disabled={isFetchingNextPage}
        className="inline-flex w-full items-center justify-center gap-2 border border-border bg-background px-3 py-2 text-xs font-medium text-muted transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
      >
        {isFetchingNextPage ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <ChevronDown className="size-3.5" aria-hidden="true" />
        )}
        {isFetchingNextPage
          ? "Loading repositories…"
          : errorMessage
            ? "Retry loading more"
            : "Show More"}
      </button>
    </div>
  );
}
