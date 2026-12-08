"use client";

import { FolderGit2, Info } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";
import { LoadingState } from "@/components/common/loading-state";
import { toApiError } from "@/lib/api/client";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useRepositoryTree } from "@/lib/hooks/use-repositories";
import { useRepositoryStore } from "@/lib/store/repository-store";
import { formatNumber } from "@/lib/format";
import { RepositoryTree } from "./repository-tree";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-surface p-4">
      <p className="text-[11px] font-medium tracking-wide text-muted uppercase">
        {label}
      </p>
      <p className="mt-1.5 text-sm font-medium text-foreground">{value}</p>
    </div>
  );
}

export function VisualizeView() {
  const hydrated = useHydrated();
  const selectedRepositoryId = useRepositoryStore(
    (state) => state.selectedRepositoryId,
  );
  const treeQuery = useRepositoryTree(
    hydrated ? selectedRepositoryId : null,
  );

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Visualize
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted">
          Inspect the repository structure captured by the backend analysis.
        </p>
      </header>

      <div className="flex items-start gap-2.5 border border-border bg-surface p-4">
        <Info className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
        <p className="text-xs leading-5 text-muted">
          Architecture, module relationship and dependency graphs are not
          exposed by the backend yet. This page shows the real repository tree
          from <code className="font-mono text-foreground">GET /api/repositories/:id/tree</code>.
        </p>
      </div>

      {!hydrated ? (
        <LoadingState label="Loading workspace…" />
      ) : !selectedRepositoryId ? (
        <EmptyState
          icon={FolderGit2}
          title="No repository selected"
          description="Select a repository from the sidebar to inspect its structure."
        />
      ) : treeQuery.isPending ? (
        <LoadingState label="Loading repository structure…" />
      ) : treeQuery.isError ? (
        <ErrorState
          title="Could not load repository structure"
          message={toApiError(treeQuery.error).message}
          onRetry={() => treeQuery.refetch()}
        />
      ) : treeQuery.data ? (
        <div className="space-y-4">
          <section
            aria-label="Repository structure summary"
            className="grid grid-cols-3 gap-px border border-border bg-border"
          >
            <Stat
              label="Files"
              value={formatNumber(treeQuery.data.stats.files)}
            />
            <Stat
              label="Directories"
              value={formatNumber(treeQuery.data.stats.directories)}
            />
            <Stat
              label="Nodes"
              value={formatNumber(treeQuery.data.stats.nodeCount)}
            />
          </section>

          <section
            aria-labelledby="structure-heading"
            className="border border-border bg-surface"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4">
              <h2
                id="structure-heading"
                className="text-xs font-semibold tracking-wide text-muted uppercase"
              >
                Repository Structure
              </h2>
              <p className="text-[11px] text-muted">
                {treeQuery.data.repository.fullName}
              </p>
            </div>
            <RepositoryTree root={treeQuery.data.tree} />
          </section>
        </div>
      ) : (
        <EmptyState
          icon={FolderGit2}
          title="No structure available"
          description="The backend returned no tree data for this repository."
        />
      )}
    </div>
  );
}
