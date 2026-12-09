"use client";

import { useQueryClient } from "@tanstack/react-query";
import { FolderGit2, Loader2, RefreshCw, ScanSearch, X } from "lucide-react";
import { GithubIcon } from "@/components/common/github-icon";
import { useEffect, useState } from "react";
import { API_BASE_URL, toApiError } from "@/lib/api/client";
import {
  beginGithubAppConnection,
  beginGithubAppInstallation,
} from "@/lib/api/github";
import { useAuth } from "@/lib/auth/auth-provider";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import {
  githubAppKeys,
  repositoryKeys,
  useGithubAppStatus,
  useGithubRepositories,
  useHealth,
  useImportRepository,
} from "@/lib/hooks/use-repositories";
import { useRepositoryStore } from "@/lib/store/repository-store";
import { AnalyzeForm } from "@/components/explore/analyze-form";
import { RepositoryList } from "./repository-list";
import { ShowMoreButton } from "./show-more-button";
import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";

interface SidebarContentProps {
  onClose?: () => void;
  showCloseButton?: boolean;
}

function SidebarContent({ onClose, showCloseButton = false }: SidebarContentProps) {
  const queryClient = useQueryClient();
  const hydrated = useHydrated();
  const { status: authStatus } = useAuth();
  const selectedRepositoryId = useRepositoryStore(
    (state) => state.selectedRepositoryId,
  );
  const setSelectedRepositoryId = useRepositoryStore(
    (state) => state.setSelectedRepositoryId,
  );
  const health = useHealth();
  const githubApp = useGithubAppStatus(authStatus === "authenticated");
  const canListRepositories = Boolean(
    authStatus === "authenticated" &&
      githubApp.data?.connected &&
      githubApp.data.installed,
  );
  const importMutation = useImportRepository();
  const [startingGithubFlow, setStartingGithubFlow] = useState(false);
  const [githubFlowError, setGithubFlowError] = useState<string | null>(null);
  const [importingRepository, setImportingRepository] = useState<string | null>(
    null,
  );
  const [importError, setImportError] = useState<string | null>(null);

  const {
    repositories,
    isLoading,
    isError,
    error,
    isFetching,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
    refetch,
  } = useGithubRepositories(canListRepositories);

  async function handleSelect(repository: (typeof repositories)[number]) {
    setImportError(null);
    if (repository.repositoryId) {
      setSelectedRepositoryId(repository.repositoryId);
      onClose?.();
      return;
    }

    setImportingRepository(repository.fullName);
    try {
      const result = await importMutation.mutateAsync(repository.url);
      setSelectedRepositoryId(result.repository.id);
      await queryClient.invalidateQueries({
        queryKey: githubAppKeys.repositories,
      });
      onClose?.();
    } catch (error) {
      setImportError(toApiError(error).message);
    } finally {
      setImportingRepository(null);
    }
  }

  function handleRefresh() {
    void queryClient.invalidateQueries({ queryKey: githubAppKeys.status });
    void queryClient.invalidateQueries({
      queryKey: githubAppKeys.repositories,
    });
    if (selectedRepositoryId) {
      void queryClient.invalidateQueries({
        queryKey: repositoryKeys.detail(selectedRepositoryId),
      });
    }
  }

  async function startGithubFlow(flow: "connect" | "install") {
    setStartingGithubFlow(true);
    setGithubFlowError(null);
    try {
      const url =
        flow === "connect"
          ? await beginGithubAppConnection()
          : await beginGithubAppInstallation();
      window.location.assign(url);
    } catch (error) {
      setGithubFlowError(toApiError(error).message);
      setStartingGithubFlow(false);
    }
  }

  const connected = health.data?.database === "connected";
  const appError = githubApp.error ? toApiError(githubApp.error) : null;

  return (
    <>
      <div className="flex h-[68px] shrink-0 items-center justify-between gap-2 border-b border-border/80 px-5">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-lg border border-accent bg-accent">
            <ScanSearch className="size-4 text-accent-foreground" aria-hidden="true" />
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
            className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-surface text-muted transition-colors hover:border-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="shrink-0 px-4 pt-4">
        <AnalyzeForm onImported={onClose} />
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 px-5 pb-3 pt-5">
        <div>
          <h2 className="font-mono text-[10px] font-semibold tracking-[0.12em] text-muted uppercase">
            <span className="text-accent-soft/60">{"// "}</span>GitHub Repositories
          </h2>
          {canListRepositories && repositories.length > 0 ? (
            <p className="mt-1 font-mono text-[10px] text-muted">
              {repositories.length} shown
            </p>
          ) : null}
        </div>
        {canListRepositories ? (
          <button
            type="button"
            onClick={handleRefresh}
            aria-label="Refresh repositories"
            className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-surface text-muted transition-colors hover:border-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
          >
            <RefreshCw
              className={`size-3.5 ${isFetching ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
          </button>
        ) : null}
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto pb-2">
        {authStatus === "loading" || githubApp.isLoading ? (
          <div className="flex items-center gap-2 px-5 py-4 font-mono text-[11px] text-muted">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Checking GitHub access…
          </div>
        ) : authStatus === "unauthenticated" ? (
          <div className="p-2">
            <EmptyState
              icon={FolderGit2}
              title="Sign in to browse repositories"
              description="Connect your GitHub account to see repositories you can access."
              compact
              action={
                <a
                  href={`${API_BASE_URL}/api/auth/github`}
                  className="inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-foreground transition hover:brightness-105 focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                >
                  <GithubIcon className="size-3.5" />
                  Sign in with GitHub
                </a>
              }
            />
          </div>
        ) : githubApp.isError && appError ? (
          <div className="p-2">
            <ErrorState
              title={
                appError.code === "GITHUB_APP_REAUTH_REQUIRED"
                  ? "Reconnect GitHub"
                  : "GitHub access unavailable"
              }
              message={appError.message}
              onRetry={
                appError.code === "GITHUB_APP_REAUTH_REQUIRED"
                  ? () => void startGithubFlow("connect")
                  : () => void githubApp.refetch()
              }
              retryLabel={
                appError.code === "GITHUB_APP_REAUTH_REQUIRED"
                  ? "Reconnect GitHub"
                  : "Try again"
              }
              compact
            />
          </div>
        ) : !githubApp.data?.connected ? (
          <div className="p-2">
            <EmptyState
              icon={FolderGit2}
              title="Connect GitHub App"
              description="Authorize read-only access to your repositories, including private repositories you can access."
              compact
              action={
                <button
                  type="button"
                  onClick={() => void startGithubFlow("connect")}
                  disabled={startingGithubFlow}
                  className="inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-foreground transition hover:brightness-105 focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none disabled:cursor-wait disabled:opacity-60"
                >
                  {startingGithubFlow ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <GithubIcon className="size-3.5" />
                  )}
                  Connect GitHub App
                </button>
              }
            />
          </div>
        ) : !githubApp.data.installed ? (
          <div className="p-2">
            <EmptyState
              icon={FolderGit2}
              title="Install the GitHub App"
              description="Choose the personal account or organization repositories the app may read."
              compact
              action={
                <button
                  type="button"
                  onClick={() => void startGithubFlow("install")}
                  disabled={startingGithubFlow}
                  className="inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-foreground transition hover:brightness-105 focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none disabled:cursor-wait disabled:opacity-60"
                >
                  {startingGithubFlow ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <GithubIcon className="size-3.5" />
                  )}
                  Install GitHub App
                </button>
              }
            />
          </div>
        ) : (
          <>
            <RepositoryList
              repositories={repositories}
              isLoading={isLoading}
              isError={isError}
              errorMessage={toApiError(error).message}
              selectedRepositoryId={hydrated ? selectedRepositoryId : null}
              onSelect={(repository) => void handleSelect(repository)}
              onRetry={() => void refetch()}
            />
            {importError ? (
              <p
                className="mx-2 mt-2 border border-red-500/30 bg-red-500/5 px-3 py-2 font-mono text-[10px] leading-5 text-red-300"
                role="alert"
              >
                {importError}
              </p>
            ) : null}
            {githubFlowError ? (
              <p
                className="mx-2 mt-2 border border-red-500/30 bg-red-500/5 px-3 py-2 font-mono text-[10px] leading-5 text-red-300"
                role="alert"
              >
                {githubFlowError}
              </p>
            ) : null}
            {importingRepository ? (
              <p className="mx-2 mt-2 flex items-center gap-2 border border-border px-3 py-2 font-mono text-[10px] text-muted">
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                Analyzing {importingRepository}…
              </p>
            ) : null}
            <ShowMoreButton
              hasNextPage={Boolean(hasNextPage)}
              isFetchingNextPage={isFetchingNextPage}
              errorMessage={
                isFetchNextPageError ? toApiError(error).message : null
              }
              onShowMore={() => void fetchNextPage()}
            />
          </>
        )}
        {githubFlowError && !githubApp.data?.connected ? (
          <p
            className="mx-2 mt-2 border border-red-500/30 bg-red-500/5 px-3 py-2 font-mono text-[10px] leading-5 text-red-300"
            role="alert"
          >
            {githubFlowError}
          </p>
        ) : null}
      </div>

      <div className="shrink-0 border-t border-border/80 px-5 py-3.5">
        <div className="flex items-center justify-between gap-2 text-xs text-muted">
          <span className="inline-flex items-center gap-2 font-mono text-[10px]">
            <GithubIcon className="size-3.5" />
            GitHub App access
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px]">
            <span
              className={`size-1.5 rounded-full ${
                health.isLoading
                  ? "bg-zinc-500"
                  : connected
                    ? "bg-accent"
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
            data-sidebar-drawer
            className="fixed inset-y-0 left-0 z-50 flex w-[320px] max-w-[85vw] flex-col border-r border-border/80 bg-sidebar"
          >
            <SidebarContent onClose={onClose} showCloseButton />
          </aside>
        </div>
      ) : null}
    </>
  );
}
