"use client";

import { FolderGit2 } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";
import { LoadingState } from "@/components/common/loading-state";
import { toApiError } from "@/lib/api/client";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useRepositoryOverview } from "@/lib/hooks/use-repositories";
import { useRepositoryStore } from "@/lib/store/repository-store";
import { LanguageBreakdown } from "@/components/explore/language-breakdown";
import { QuickActions } from "@/components/explore/quick-actions";
import { RepositoryOverview } from "@/components/explore/repository-overview";

export function ExploreView() {
  const hydrated = useHydrated();
  const selectedRepositoryId = useRepositoryStore(
    (state) => state.selectedRepositoryId,
  );
  const overviewQuery = useRepositoryOverview(
    hydrated ? selectedRepositoryId : null,
  );

  return (
    <div>
      {!hydrated ? (
        <LoadingState label="Loading your workspace…" />
      ) : !selectedRepositoryId ? (
        <EmptyState
          icon={FolderGit2}
          title="No repository selected"
          description="Select a repository from the sidebar, or add a GitHub repository you can access."
        />
      ) : overviewQuery.isPending ? (
        <LoadingState label="Loading repository overview…" />
      ) : overviewQuery.isError ? (
        <ErrorState
          title="Could not load repository"
          message={toApiError(overviewQuery.error).message}
          onRetry={() => overviewQuery.refetch()}
        />
      ) : overviewQuery.data ? (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-3">
          <div className="xl:col-span-2">
            <RepositoryOverview overview={overviewQuery.data} />
          </div>

          <div className="space-y-5">
            <section
              aria-labelledby="languages-heading"
              className="rounded-xl border border-border/80 bg-surface/80 p-5 shadow-[0_12px_35px_rgba(0,0,0,0.12)]"
            >
              <div className="flex items-center justify-between gap-2">
                <h3
                  id="languages-heading"
                  className="font-mono text-[10px] font-semibold tracking-[0.12em] text-muted uppercase"
                >
                  <span className="text-accent-soft/60">{"// "}</span>Languages
                </h3>
                <span className="font-mono text-[10px] text-muted">
                  {overviewQuery.data.languages.length} detected
                </span>
              </div>
              <div className="mt-3">
                <LanguageBreakdown languages={overviewQuery.data.languages} />
              </div>
            </section>

            <QuickActions overview={overviewQuery.data} />
          </div>
        </div>
      ) : (
        <EmptyState
          icon={FolderGit2}
          title="No repository data"
          description="The repository was found, but no analysis data is available yet. Run an analysis to populate it."
        />
      )}
    </div>
  );
}
