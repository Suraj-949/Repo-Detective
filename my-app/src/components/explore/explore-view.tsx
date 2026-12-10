"use client";

import { FolderGit2, KeyRound, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AiSettingsDialog } from "@/components/dashboard/ai-settings-dialog";
import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";
import { LoadingState } from "@/components/common/loading-state";
import { toApiError } from "@/lib/api/client";
import type { RepositoryTreeNode } from "@/lib/api/types";
import { buildRepositoryIndex, findEntryPoints } from "@/lib/explore/analysis";
import { useAiSettings } from "@/lib/hooks/use-ai";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import {
  useRepositoryOverview,
  useRepositoryTree,
} from "@/lib/hooks/use-repositories";
import { useRepositoryStore } from "@/lib/store/repository-store";
import { AiTaskCard } from "./ai-task-card";
import { ArchitecturePanel } from "./architecture-panel";
import { ExplorerNav, type ExploreSection } from "./explorer-nav";
import { FileExplorer } from "./file-explorer";
import { FolderExplorer } from "./folder-explorer";
import { IntelligencePanel } from "./intelligence-panel";
import { OnboardingPanel } from "./onboarding-panel";
import { OverviewPanel } from "./overview-panel";
import { TracingPanel } from "./tracing-panel";
import { secondaryButtonClass } from "./ui";

const EMPTY_TREE: RepositoryTreeNode = {
  name: "Repository",
  path: "",
  type: "DIRECTORY",
  children: [],
};

export function ExploreView() {
  const hydrated = useHydrated();
  const selectedRepositoryId = useRepositoryStore(
    (state) => state.selectedRepositoryId,
  );
  const overviewQuery = useRepositoryOverview(
    hydrated ? selectedRepositoryId : null,
  );
  const treeQuery = useRepositoryTree(hydrated ? selectedRepositoryId : null);
  const aiSettingsQuery = useAiSettings(hydrated);

  // Handoff from the Visualize graph. The graph sets `pendingFilePath` and then
  // routes here, so this component mounts with the request already queued: read
  // it during initialisation instead of synchronously setting state in an effect.
  const [activeSection, setActiveSection] = useState<ExploreSection>(() =>
    useRepositoryStore.getState().pendingFilePath ? "files" : "overview",
  );
  const [selectedFile, setSelectedFile] = useState<string | null>(
    () => useRepositoryStore.getState().pendingFilePath,
  );
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);

  const pendingFilePath = useRepositoryStore((state) => state.pendingFilePath);
  const setPendingFilePath = useRepositoryStore(
    (state) => state.setPendingFilePath,
  );

  // Consume the one-shot handoff once it has been applied above.
  useEffect(() => {
    if (pendingFilePath) {
      setPendingFilePath(null);
    }
  }, [pendingFilePath, setPendingFilePath]);

  const index = useMemo(
    () => buildRepositoryIndex(treeQuery.data?.tree ?? EMPTY_TREE),
    [treeQuery.data],
  );

  const overviewEvidenceFiles = useMemo(() => {
    const readme = index.files.find((file) => /(^|\/)readme(\.[a-z0-9]+)?$/i.test(file.path));
    const manifest = index.files.find((file) =>
      /(^|\/)(?:package\.json|pyproject\.toml|Cargo\.toml|go\.mod)$/i.test(file.path),
    );
    const entry = findEntryPoints(index, 1)[0];
    return Array.from(
      new Set([readme?.path, manifest?.path, entry?.path].filter((p): p is string => Boolean(p))),
    ).slice(0, 3);
  }, [index]);

  const overviewSummaryPrompt = useMemo(() => {
    const name = overviewQuery.data?.fullName ?? "this repository";
    const description = overviewQuery.data?.description ?? "not provided";
    const languages =
      overviewQuery.data?.languages
        .slice(0, 5)
        .map((l) => l.language)
        .join(", ") || "unknown";
    const stack =
      overviewQuery.data?.technologies
        .slice(0, 8)
        .map((t) => `${t.name} (${t.category})`)
        .join(", ") || "not detected";

    return [
      `Summarize what ${name} does and what problem it solves, grounded in the repository context and attached files.`,
      "Cover: 1) Core purpose and target users, 2) Key capabilities visible in the code/docs, 3) How the main tech stack fits together.",
      "Separate verified facts from inferred details. Do not invent features or endpoints.",
      "",
      `Description: ${description}`,
      `Languages: ${languages}`,
      `Detected stack: ${stack}`,
    ].join("\n");
  }, [overviewQuery.data]);

  // Keep selections valid when the user switches repositories without an
  // effect: a stale path simply resolves to null and the panels re-pick.
  const effectiveSelectedFile =
    selectedFile && index.filesByPath.has(selectedFile) ? selectedFile : null;
  const effectiveSelectedFolder =
    selectedFolder && index.folderByPath.has(selectedFolder) ? selectedFolder : null;

  const openFile = useCallback((path: string) => {
    if (!path) {
      return;
    }
    setSelectedFile(path);
    setActiveSection("files");
  }, []);

  const openFolder = useCallback((path: string) => {
    setSelectedFolder(path);
    setActiveSection("folders");
  }, []);

  const openSection = useCallback((section: ExploreSection) => {
    setActiveSection(section);
  }, []);

  const aiReady = Boolean(
    aiSettingsQuery.data?.userKeyConfigured ||
      aiSettingsQuery.data?.serverKeyConfigured,
  );

  if (!hydrated) {
    return <LoadingState label="Loading your workspace…" />;
  }

  if (!selectedRepositoryId) {
    return (
      <EmptyState
        icon={FolderGit2}
        title="No repository selected"
        description="Select a repository from the sidebar, or add a GitHub repository you can access."
      />
    );
  }

  if (overviewQuery.isPending) {
    return <LoadingState label="Loading repository overview…" />;
  }

  if (overviewQuery.isError) {
    return (
      <ErrorState
        title="Could not load repository"
        message={toApiError(overviewQuery.error).message}
        onRetry={() => overviewQuery.refetch()}
      />
    );
  }

  if (!overviewQuery.data) {
    return (
      <EmptyState
        icon={FolderGit2}
        title="No repository data"
        description="The repository was found, but no analysis data is available yet. Run an analysis to populate it."
      />
    );
  }

  const overview = overviewQuery.data;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-wide text-muted uppercase">
            Code Explorer
          </p>
          <h1 className="mt-1 truncate text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            {overview.fullName}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
            Grounded in the stored repository tree. Deterministic findings are labelled
            separately from AI interpretations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-surface/80 px-3 py-1.5 text-xs font-medium text-muted">
            <span
              className={`size-2 rounded-full ${aiReady ? "bg-emerald-400" : "bg-zinc-500"}`}
              aria-hidden="true"
            />
            {aiReady ? "AI ready" : "AI key not set"}
          </span>
          <button
            type="button"
            onClick={() => setAiSettingsOpen(true)}
            className={secondaryButtonClass}
          >
            {aiReady ? (
              <Sparkles className="size-3.5" aria-hidden="true" />
            ) : (
              <KeyRound className="size-3.5" aria-hidden="true" />
            )}
            AI settings
          </button>
        </div>
      </header>

      <div className="overflow-hidden rounded-xl border border-border/70 bg-surface/75 ring-1 ring-white/[0.03]">
        <ExplorerNav active={activeSection} onChange={openSection} />
      </div>

      {treeQuery.isPending ? (
        <div className="rounded-xl border border-border/80 bg-surface/60">
          <LoadingState label="Indexing repository structure…" />
        </div>
      ) : treeQuery.isError ? (
        <div className="rounded-xl border border-border/80 bg-surface/60">
          <ErrorState
            title="Could not load the repository tree"
            message={toApiError(treeQuery.error).message}
            onRetry={() => treeQuery.refetch()}
          />
        </div>
      ) : (
        <div
          key={overview.id}
          id="explore-panel"
          role="tabpanel"
          aria-labelledby={`explore-tab-${activeSection}`}
          tabIndex={0}
          className="focus-visible:outline-none"
        >
          {activeSection === "overview" ? (
            <div className="space-y-5">
              <OverviewPanel
                overview={overview}
                index={index}
                onOpenFile={openFile}
                onOpenFolder={openFolder}
                onOpenSection={openSection}
              />
              <AiTaskCard
                repositoryId={overview.id}
                title="AI project summary"
                description="Generate an evidence-backed summary of what this repository does and which problem it solves, using the README, manifest, and entry point."
                actionLabel="Summarize project"
                prompt={overviewSummaryPrompt}
                filePaths={overviewEvidenceFiles}
                onOpenAiSettings={() => setAiSettingsOpen(true)}
              />
            </div>
          ) : null}

          {activeSection === "folders" ? (
            <FolderExplorer
              repositoryId={overview.id}
              index={index}
              selectedFolder={effectiveSelectedFolder}
              onSelectFolder={setSelectedFolder}
              onOpenFile={openFile}
              onOpenAiSettings={() => setAiSettingsOpen(true)}
            />
          ) : null}

          {activeSection === "architecture" ? (
            <ArchitecturePanel
              repositoryId={overview.id}
              index={index}
              overview={overview}
              onOpenFolder={openFolder}
              onOpenFile={openFile}
              onOpenAiSettings={() => setAiSettingsOpen(true)}
            />
          ) : null}

          {activeSection === "files" ? (
            <FileExplorer
              repositoryId={overview.id}
              repositoryFullName={overview.fullName}
              defaultBranch={overview.defaultBranch}
              index={index}
              selectedPath={effectiveSelectedFile}
              onSelectPath={setSelectedFile}
              onOpenAiSettings={() => setAiSettingsOpen(true)}
            />
          ) : null}

          {activeSection === "tracing" ? (
            <TracingPanel
              repositoryId={overview.id}
              index={index}
              onOpenFile={openFile}
              onOpenAiSettings={() => setAiSettingsOpen(true)}
            />
          ) : null}

          {activeSection === "intelligence" ? (
            <IntelligencePanel
              repositoryId={overview.id}
              index={index}
              frameworkInfo={overview.frameworkInfo}
              onOpenFile={openFile}
              onOpenAiSettings={() => setAiSettingsOpen(true)}
            />
          ) : null}

          {activeSection === "onboarding" ? (
            <OnboardingPanel
              repositoryId={overview.id}
              index={index}
              overview={overview}
              onOpenFile={openFile}
              onOpenFolder={openFolder}
              onOpenAiSettings={() => setAiSettingsOpen(true)}
            />
          ) : null}
        </div>
      )}

      <AiSettingsDialog
        open={aiSettingsOpen}
        onClose={() => setAiSettingsOpen(false)}
      />
    </div>
  );
}
