"use client";

import { ReactFlowProvider } from "@xyflow/react";
import { FolderGit2, Network } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";
import { LoadingState } from "@/components/common/loading-state";
import { toApiError } from "@/lib/api/client";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useRepositoryGraph } from "@/lib/hooks/use-repositories";
import { useRepositoryStore } from "@/lib/store/repository-store";
import { GraphWorkspace } from "./graph-workspace";

export function VisualizeView() {
  const hydrated = useHydrated();
  const selectedRepositoryId = useRepositoryStore(
    (state) => state.selectedRepositoryId,
  );
  const graphQuery = useRepositoryGraph(
    hydrated ? selectedRepositoryId : null,
    true,
  );

  if (!hydrated) {
    return <LoadingState label="Loading workspace…" />;
  }

  if (!selectedRepositoryId) {
    return (
      <div className="space-y-5">
        <Header />
        <EmptyState
          icon={FolderGit2}
          title="No repository selected"
          description="Select a repository from the sidebar to inspect its import graph."
        />
      </div>
    );
  }

  if (graphQuery.isPending) {
    return (
      <div className="space-y-5">
        <Header />
        <LoadingState label="Parsing imports and building the dependency graph…" />
      </div>
    );
  }

  if (graphQuery.isError) {
    return (
      <div className="space-y-5">
        <Header />
        <ErrorState
          title="Could not load the dependency graph"
          message={toApiError(graphQuery.error).message}
          onRetry={() => graphQuery.refetch()}
        />
      </div>
    );
  }

  if (!graphQuery.data || graphQuery.data.nodes.length === 0) {
    return (
      <div className="space-y-5">
        <Header />
        <EmptyState
          icon={Network}
          title="No graph available"
          description="This analysis contains no JavaScript or TypeScript files to chart. Import a repository with source files to see its dependency graph."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Header />
      <ReactFlowProvider>
        <GraphWorkspace
          key={graphQuery.data.repository.id}
          graph={graphQuery.data}
          onRefresh={() => {
            void graphQuery.refetch();
          }}
          refreshing={graphQuery.isFetching && !graphQuery.isPending}
        />
      </ReactFlowProvider>
    </div>
  );
}

function Header() {
  return (
    <header>
      <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
        Visualize
      </h1>
      <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted">
        Interactive repository dependency graph built from every analysed source
        file and the internal imports detected in it.
      </p>
    </header>
  );
}
