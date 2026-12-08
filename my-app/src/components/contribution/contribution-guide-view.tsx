"use client";

import {
  Box,
  CheckCircle2,
  ExternalLink,
  FileCode2,
  FolderGit2,
  GitBranch,
  GitPullRequest,
  Package,
  Terminal,
} from "lucide-react";
import { CopyButton } from "@/components/common/copy-button";
import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";
import { LoadingState } from "@/components/common/loading-state";
import { toApiError } from "@/lib/api/client";
import type { FrameworkInfo } from "@/lib/api/types";
import { cloneUrl } from "@/lib/format";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useRepositoryOverview } from "@/lib/hooks/use-repositories";
import { useRepositoryStore } from "@/lib/store/repository-store";

function Signal({
  label,
  values,
}: {
  label: string;
  values: string[];
}) {
  return (
    <div>
      <p className="text-[11px] font-medium tracking-wide text-muted uppercase">
        {label}
      </p>
      {values.length > 0 ? (
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {values.map((value) => (
            <li
              key={value}
              className="border border-border bg-background px-2 py-1 text-xs text-foreground"
            >
              {value}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1.5 text-xs text-muted">None detected</p>
      )}
    </div>
  );
}

function SetupSignals({ info }: { info: FrameworkInfo }) {
  return (
    <div className="space-y-4">
      <Signal label="Package managers" values={info.packageManagers} />
      <Signal label="Manifest files" values={info.manifestFiles} />
      <Signal label="Frameworks" values={info.frameworks} />
      <div className="flex flex-wrap gap-2 pt-1">
        <span className="inline-flex items-center gap-1.5 border border-border bg-background px-2 py-1 text-xs text-muted">
          <Box className="size-3.5" aria-hidden="true" />
          Dockerfile: {info.hasDockerfile ? "detected" : "not detected"}
        </span>
        <span className="inline-flex items-center gap-1.5 border border-border bg-background px-2 py-1 text-xs text-muted">
          <GitBranch className="size-3.5" aria-hidden="true" />
          CI: {info.hasCi ? "detected" : "not detected"}
        </span>
        <span className="inline-flex items-center gap-1.5 border border-border bg-background px-2 py-1 text-xs text-muted">
          <CheckCircle2 className="size-3.5" aria-hidden="true" />
          Tests: {info.hasTests ? "detected" : "not detected"}
        </span>
      </div>
    </div>
  );
}

export function ContributionGuideView() {
  const hydrated = useHydrated();
  const selectedRepositoryId = useRepositoryStore(
    (state) => state.selectedRepositoryId,
  );
  const overviewQuery = useRepositoryOverview(
    hydrated ? selectedRepositoryId : null,
  );
  const overview = overviewQuery.data;

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Contribution Guide
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted">
          Repository access and detected setup signals from the analysis.
        </p>
      </header>

      <div className="flex items-start gap-2.5 border border-border bg-surface p-4">
        <GitPullRequest
          className="mt-0.5 size-4 shrink-0 text-muted"
          aria-hidden="true"
        />
        <p className="text-xs leading-5 text-muted">
          Generated contribution guides are not available yet. The backend does
          not expose a contribution-guide endpoint, so this page only shows
          information the analysis actually returns.
        </p>
      </div>

      {!hydrated ? (
        <LoadingState label="Loading workspace…" />
      ) : !selectedRepositoryId ? (
        <EmptyState
          icon={FolderGit2}
          title="No repository selected"
          description="Select a repository from the sidebar to view its repository access details and detected setup signals."
        />
      ) : overviewQuery.isPending ? (
        <LoadingState label="Loading repository analysis…" />
      ) : overviewQuery.isError ? (
        <ErrorState
          title="Could not load repository analysis"
          message={toApiError(overviewQuery.error).message}
          onRetry={() => overviewQuery.refetch()}
        />
      ) : overview ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <section
            aria-labelledby="repository-access-heading"
            className="border border-border bg-surface p-4"
          >
            <h2
              id="repository-access-heading"
              className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted uppercase"
            >
              <Terminal className="size-3.5" aria-hidden="true" />
              Repository Access
            </h2>

            <p className="mt-2 text-xs leading-5 text-muted">
              Clone the public repository to inspect it locally using the actual
              repository URL.
            </p>

            <div className="mt-3 flex items-start justify-between gap-3 border border-border bg-background p-3">
              <code className="min-w-0 flex-1 overflow-x-auto font-mono text-xs text-foreground">
                git clone {cloneUrl(overview.url)}
              </code>
              <CopyButton value={`git clone ${cloneUrl(overview.url)}`} />
            </div>

            <a
              href={overview.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-muted transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
            >
              <ExternalLink className="size-3.5" aria-hidden="true" />
              Open {overview.fullName} on GitHub
            </a>
          </section>

          <section
            aria-labelledby="setup-signals-heading"
            className="border border-border bg-surface p-4"
          >
            <h2
              id="setup-signals-heading"
              className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted uppercase"
            >
              <Package className="size-3.5" aria-hidden="true" />
              Detected Setup Signals
            </h2>

            {overview.frameworkInfo ? (
              <div className="mt-3">
                <SetupSignals info={overview.frameworkInfo} />
              </div>
            ) : (
              <div className="mt-3 flex items-start gap-2 text-xs leading-5 text-muted">
                <FileCode2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                No completed analysis is available for this repository yet. Run an
                analysis from Explore to populate setup signals.
              </div>
            )}
          </section>
        </div>
      ) : (
        <EmptyState
          icon={FolderGit2}
          title="No repository analysis"
          description="Run an analysis from Explore to populate repository access and setup signals."
        />
      )}
    </div>
  );
}
