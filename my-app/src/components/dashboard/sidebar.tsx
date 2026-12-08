"use client";

import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw, ScanSearch, X } from "lucide-react";
import { GithubIcon } from "@/components/common/github-icon";
import { useEffect } from "react";
import { toApiError } from "@/lib/api/client";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useHealth, useRepositories } from "@/lib/hooks/use-repositories";
import { useRepositoryStore } from "@/lib/store/repository-store";
import { AnalyzeForm } from "@/components/explore/analyze-form";
import { RepositoryList } from "./repository-list";
import { ShowMoreButton } from "./show-more-button";

interface SidebarContentProps {
  onClose?: () => void;
  showCloseButton?: boolean;
}

function SidebarContent({ onClose, showCloseButton = false }: SidebarContentProps) {
  const queryClient = useQueryClient();
  const hydrated = useHydrated();
  const selectedRepositoryId = useRepositoryStore(
    (state) => state.selectedRepositoryId,
  );
  const setSelectedRepositoryId = useRepositoryStore(
    (state) => state.setSelectedRepositoryId,
  );
  const health = useHealth();

  const {
    repositories,
    total,
    isLoading,
    isError,
    error,
    isFetching,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
    refetch,
  } = useRepositories();

  function handleSelect(repositoryId: string) {
    setSelectedRepositoryId(repositoryId);
    onClose?.();
  }

  function handleRefresh() {
    queryClient.invalidateQueries({ queryKey: ["repositories"] });
    if (selectedRepositoryId) {
      queryClient.invalidateQueries({
        queryKey: ["repository", selectedRepositoryId],
      });
    }
  }

  const connected = health.data?.database === "connected";

  return (
    <>
      <div className="flex h-[68px] shrink-0 items-center justify-between gap-2 border-b border-border/80 px-5">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-lg border border-white/15 bg-white/[0.07]">
            <ScanSearch className="size-4 text-foreground" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold tracking-tight text-foreground">
            Repo Detective
          </span>
        </div>

        {showCloseButton ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close repository sidebar"
            className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-surface text-muted transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="shrink-0 px-4 pt-4">
        <AnalyzeForm />
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 px-5 pb-3 pt-5">
        <div>
          <h2 className="text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
            Your Repositories
          </h2>
          {total > 0 ? (
            <p className="mt-1 text-xs text-muted">{total} imported</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          aria-label="Refresh repositories"
          className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-surface text-muted transition-colors hover:border-white/25 hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
        >
          <RefreshCw
            className={`size-3.5 ${isFetching ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
        </button>
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto pb-2">
        <RepositoryList
          repositories={repositories}
          isLoading={isLoading}
          isError={isError}
          errorMessage={toApiError(error).message}
          selectedRepositoryId={hydrated ? selectedRepositoryId : null}
          onSelect={handleSelect}
          onRetry={() => refetch()}
        />
        <ShowMoreButton
          hasNextPage={Boolean(hasNextPage)}
          isFetchingNextPage={isFetchingNextPage}
          errorMessage={
            isFetchNextPageError ? toApiError(error).message : null
          }
          onShowMore={() => fetchNextPage()}
        />
      </div>

      <div className="shrink-0 border-t border-border/80 px-5 py-3.5">
        <div className="flex items-center justify-between gap-2 text-xs text-muted">
          <span className="inline-flex items-center gap-2">
            <GithubIcon className="size-3.5" />
            Imported repositories
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`size-1.5 rounded-full ${
                health.isLoading
                  ? "bg-zinc-500"
                  : connected
                    ? "bg-zinc-400"
                    : "bg-red-400"
              }`}
              aria-hidden="true"
            />
            {health.isLoading
              ? "Checking API"
              : connected
                ? "API connected"
                : "API unavailable"}
          </span>
        </div>
      </div>
    </>
  );
}

interface SidebarProps {
  mobileOpen: boolean;
  onClose: () => void;
}

export function Sidebar({ mobileOpen, onClose }: SidebarProps) {
  useEffect(() => {
    if (!mobileOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";

    const drawer = document.querySelector<HTMLElement>("[data-sidebar-drawer]");

    function getFocusable(): HTMLElement[] {
      if (!drawer) {
        return [];
      }

      return Array.from(
        drawer.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const focusable = getFocusable();
      if (focusable.length === 0) {
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    getFocusable()[0]?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [mobileOpen, onClose]);

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[320px] flex-col border-r border-border/80 bg-sidebar lg:flex">
        <SidebarContent />
      </aside>

      {mobileOpen ? (
        <div className="lg:hidden">
          <button
            type="button"
            aria-label="Close repository sidebar"
            onClick={onClose}
            className="fixed inset-0 z-40 cursor-default bg-black/60"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Repository sidebar"
            className="fixed inset-y-0 left-0 z-50 flex w-[320px] max-w-[85vw] flex-col border-r border-border/80 bg-sidebar"
          >
            <SidebarContent onClose={onClose} showCloseButton />
          </aside>
        </div>
      ) : null}
    </>
  );
}
