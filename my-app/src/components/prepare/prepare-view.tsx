"use client";

import Link from "next/link";
import { FolderGit2, MessageSquare, Network, Sparkles } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { LoadingState } from "@/components/common/loading-state";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useRepositoryOverview } from "@/lib/hooks/use-repositories";
import { useRepositoryStore } from "@/lib/store/repository-store";

const linkButtonClass =
  "inline-flex items-center justify-center gap-2 border border-border bg-background px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none";

export function PrepareView() {
  const hydrated = useHydrated();
  const selectedRepositoryId = useRepositoryStore(
    (state) => state.selectedRepositoryId,
  );
  const overviewQuery = useRepositoryOverview(
    hydrated ? selectedRepositoryId : null,
  );

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Prepare
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted">
          Use repository context to prepare for interviews and technical
          discussions.
        </p>
      </header>

      {!hydrated ? (
        <LoadingState label="Loading workspace…" />
      ) : !selectedRepositoryId ? (
        <EmptyState
          icon={FolderGit2}
          title="No repository selected"
          description="Select a repository from the sidebar to use it as interview-preparation context."
        />
      ) : (
        <div className="space-y-4">
          {overviewQuery.data ? (
            <p className="text-xs text-muted">
              Repository:{" "}
              <span className="font-medium text-foreground">
                {overviewQuery.data.fullName}
              </span>
            </p>
          ) : null}

          <EmptyState
            icon={MessageSquare}
            title="Interview preparation is not available yet"
            description="The backend currently implements codebase exploration only. There are no endpoints for generated interview questions, project explanations, technical Q&A or code-understanding answers, so this page does not fabricate them."
          />

          <section className="border border-border bg-surface p-4">
            <h2 className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted uppercase">
              <Sparkles className="size-3.5" aria-hidden="true" />
              Available today
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              The deterministic analysis already gives you real material to
              study: detected technologies, language distribution, manifest
              files, package managers and repository structure.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href="/" className={linkButtonClass}>
                Explore tech stack
              </Link>
              <Link href="/visualize" className={linkButtonClass}>
                <Network className="size-4" aria-hidden="true" />
                Browse structure
              </Link>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
