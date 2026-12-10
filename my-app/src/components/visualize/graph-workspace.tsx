"use client";

import {
  GitBranch,
  LayoutGrid,
  Maximize,
  Maximize2,
  Minimize,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  RotateCcw,
  Workflow,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RepositoryGraphResponse } from "@/lib/api/types";
import {
  collectCycleNodeIds,
  DEFAULT_GRAPH_FILTERS,
  filterGraph,
  findCycleForNode,
  hasActiveGraphFilters,
  type GraphFilterState,
} from "@/lib/explore/graph";
import { useRepositoryStore } from "@/lib/store/repository-store";
import { formatNumber } from "@/lib/format";
import { primaryButtonClass, secondaryButtonClass } from "@/components/explore/ui";
import { FileDetailsPanel } from "./file-details-panel";
import { GraphCanvas } from "./graph-canvas";
import { GraphSidebar } from "./graph-sidebar";

interface GraphWorkspaceProps {
  graph: RepositoryGraphResponse;
  onRefresh: () => void;
  refreshing: boolean;
}

function HeaderStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <span className="font-mono text-[9px] tracking-wide text-muted/70 uppercase">
        {label}
      </span>
      <span className="font-mono text-[12px] text-foreground">{value}</span>
    </div>
  );
}

export function GraphWorkspace({ graph, onRefresh, refreshing }: GraphWorkspaceProps) {
  const router = useRouter();
  const setPendingFilePath = useRepositoryStore((state) => state.setPendingFilePath);

  const [filters, setFilters] = useState<GraphFilterState>(DEFAULT_GRAPH_FILTERS);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [layoutRequest, setLayoutRequest] = useState(0);
  const [resetRequest, setResetRequest] = useState(0);
  const [fitRequest, setFitRequest] = useState(0);
  const [focusRequest, setFocusRequest] = useState<{
    nodeId: string;
    token: number;
  } | null>(null);

  const shellRef = useRef<HTMLDivElement | null>(null);

  // Mirror a native fullscreen exit (Escape / browser UI) into component
  // state. Entering fullscreen is state-driven so the workspace still fills the
  // viewport in browsers that refuse the Fullscreen API.
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // Escape exits the overlay fallback too, and the body must not scroll behind
  // the full-screen workspace.
  useEffect(() => {
    if (!isFullscreen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }
      setIsFullscreen(false);
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => undefined);
      }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isFullscreen]);

  const toggleFullscreen = useCallback(async () => {
    if (isFullscreen) {
      setIsFullscreen(false);
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => undefined);
      }
      return;
    }

    setIsFullscreen(true);
    try {
      // Best effort: native fullscreen hides browser chrome where allowed. The
      // fixed overlay already fills the viewport when this is refused.
      await shellRef.current?.requestFullscreen();
    } catch {
      // Keep the in-page overlay.
    }
  }, [isFullscreen]);

  const cycleNodeIds = useMemo(
    () => collectCycleNodeIds(graph.stats.circularDependencies),
    [graph.stats.circularDependencies],
  );

  const effectiveFilters = useMemo(
    () => ({ ...filters, focusNodeId: selectedNodeId }),
    [filters, selectedNodeId],
  );

  const filtered = useMemo(
    () => filterGraph(graph.nodes, graph.edges, effectiveFilters, cycleNodeIds),
    [graph.nodes, graph.edges, effectiveFilters, cycleNodeIds],
  );

  const selectedNode = useMemo(
    () => graph.nodes.find((node) => node.id === selectedNodeId) ?? null,
    [graph.nodes, selectedNodeId],
  );
  const selectedCycle = selectedNodeId
    ? findCycleForNode(selectedNodeId, graph.stats.circularDependencies)
    : null;

  const onChangeFilters = useCallback((patch: Partial<GraphFilterState>) => {
    setFilters((current) => ({ ...current, ...patch }));
  }, []);

  const onResetFilters = useCallback(() => {
    setFilters(DEFAULT_GRAPH_FILTERS);
  }, []);

  const openInExplorer = useCallback(
    (path: string) => {
      setPendingFilePath(path);
      router.push("/");
    },
    [router, setPendingFilePath],
  );

  const handleSelectNode = useCallback((nodeId: string) => {
    setSelectedNodeId(nodeId);
    setSidebarOpen(false);
  }, []);

  const commit = graph.repository.lastCommitSha;
  const branch = graph.repository.branch;

  return (
    <div
      ref={shellRef}
      className={
        isFullscreen
          ? "fixed inset-0 z-50 flex h-dvh w-screen flex-col gap-3 overflow-hidden bg-background p-3 sm:p-4"
          : "space-y-3"
      }
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-lg font-semibold tracking-tight text-foreground">
              {graph.repository.fullName}
            </h1>
            <span className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-surface/70 px-1.5 py-0.5 font-mono text-[10px] text-muted">
              <GitBranch className="size-3" aria-hidden="true" />
              {branch}
            </span>
            {commit ? (
              <span
                className="rounded-md border border-border/70 bg-surface/70 px-1.5 py-0.5 font-mono text-[10px] text-muted"
                title={`Commit ${commit}`}
              >
                {commit.slice(0, 7)}
              </span>
            ) : null}
            <span
              className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] ${
                graph.cacheStatus === "hit"
                  ? "border-border/70 bg-surface/70 text-muted"
                  : "border-emerald-400/30 bg-emerald-400/10 text-emerald-300/85"
              }`}
              title={
                graph.cacheStatus === "hit"
                  ? "Served from the versioned graph cache"
                  : "Parsed from source during this request"
              }
            >
              {graph.cacheStatus === "hit" ? "cached" : "parsed now"}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-4">
            <HeaderStat label="files" value={formatNumber(graph.stats.files)} />
            <HeaderStat label="deps" value={formatNumber(graph.stats.dependencies)} />
            <HeaderStat label="folders" value={formatNumber(graph.stats.folders)} />
            <HeaderStat label="cycles" value={formatNumber(graph.stats.cycleCount)} />
            <HeaderStat
              label="entry points"
              value={formatNumber(graph.stats.entryPoints)}
            />
            <HeaderStat
              label="orphans"
              value={formatNumber(graph.stats.potentialOrphans)}
            />
            <p className="font-mono text-[10px] text-muted/70">
              parser v{graph.parserVersion}
              {graph.analyzedAt
                ? ` · analysis ${new Date(graph.analyzedAt).toLocaleDateString()}`
                : ""}
            </p>
          </div>

          {graph.truncated ? (
            <p className="mt-1.5 font-mono text-[10px] text-amber-300/85">
              Large repository: {graph.skippedFiles} source file
              {graph.skippedFiles === 1 ? "" : "s"} beyond the graph limit were skipped.
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
            className={`${secondaryButtonClass} hidden px-2.5 md:inline-flex`}
            aria-label={sidebarCollapsed ? "Show file sidebar" : "Hide file sidebar"}
            aria-pressed={!sidebarCollapsed}
            title={sidebarCollapsed ? "Show the file sidebar" : "Hide the file sidebar"}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="size-3.5" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="size-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen((open) => !open)}
            className={`${secondaryButtonClass} md:hidden`}
            aria-label="Toggle file filters"
            aria-expanded={sidebarOpen}
          >
            <PanelLeft className="size-3.5" aria-hidden="true" />
            Files
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className={secondaryButtonClass}
            title="Re-request the graph; the server returns the cached graph unless the commit changed"
          >
            <RefreshCw
              className={`size-3.5 ${refreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setLayoutRequest((value) => value + 1)}
            className={secondaryButtonClass}
            title="Re-run the ELK auto layout"
          >
            <Workflow className="size-3.5" aria-hidden="true" />
            Auto Layout
          </button>
          <button
            type="button"
            onClick={() => setResetRequest((value) => value + 1)}
            className={secondaryButtonClass}
            title="Undo manual dragging and restore the last auto layout"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Reset Layout
          </button>
          <button
            type="button"
            onClick={() => setFitRequest((value) => value + 1)}
            className={primaryButtonClass}
          >
            <Maximize2 className="size-3.5" aria-hidden="true" />
            Fit to Screen
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className={secondaryButtonClass}
            aria-pressed={isFullscreen}
            title={isFullscreen ? "Exit browser full screen (Esc)" : "Expand the graph to browser full screen"}
          >
            {isFullscreen ? (
              <Minimize className="size-3.5" aria-hidden="true" />
            ) : (
              <Maximize className="size-3.5" aria-hidden="true" />
            )}
            {isFullscreen ? "Exit Full Screen" : "Full Screen"}
          </button>
        </div>
      </header>

      <section
        aria-label="Dependency graph workspace"
        className={`relative flex overflow-hidden rounded-xl border border-border/80 bg-background ${
          isFullscreen
            ? "min-h-0 flex-1"
            : "h-[calc(100dvh-260px)] min-h-[560px]"
        }`}
      >
        <aside
          className={`${
            sidebarOpen
              ? "absolute inset-y-0 left-0 z-30 flex w-72 border-r border-border bg-sidebar shadow-2xl md:static md:z-auto md:shadow-none"
              : "hidden border-r border-border bg-sidebar md:flex"
          } md:shrink-0 md:min-w-0 md:overflow-hidden md:transition-[width,opacity] md:duration-200 md:ease-out ${
            sidebarCollapsed
              ? "md:w-0 md:border-r-0 md:opacity-0"
              : "md:w-64 md:opacity-100"
          }`}
        >
          <div className="flex h-full w-72 shrink-0 flex-col md:w-64">
            <GraphSidebar
              nodes={graph.nodes}
              filters={filters}
              cycleNodeIds={cycleNodeIds}
              stats={graph.stats}
              visibleCount={filtered.nodes.length}
              totalCount={graph.nodes.length}
              selectedNodeId={selectedNodeId}
              onChange={onChangeFilters}
              onReset={onResetFilters}
              onSelectNode={handleSelectNode}
            />
          </div>
        </aside>

        {sidebarOpen ? (
          <button
            type="button"
            aria-label="Close file filters"
            onClick={() => setSidebarOpen(false)}
            className="absolute inset-0 z-20 bg-background/60 md:hidden"
          />
        ) : null}

        {sidebarCollapsed ? (
          <button
            type="button"
            onClick={() => setSidebarCollapsed(false)}
            aria-label="Show file sidebar"
            title="Show the file sidebar"
            className="absolute top-1/2 left-2 z-20 hidden -translate-y-1/2 rounded-md border border-border bg-surface/90 p-1.5 text-muted shadow-lg transition-colors hover:border-foreground/40 hover:text-foreground md:flex"
          >
            <PanelLeftOpen className="size-3.5" aria-hidden="true" />
          </button>
        ) : null}

        <div className="min-w-0 flex-1">
          <GraphCanvas
            nodes={filtered.nodes}
            edges={filtered.edges}
            cycles={graph.stats.circularDependencies}
            cycleNodeIds={filtered.cycleNodeIds}
            matchedIds={filtered.matchedIds}
            searchActive={filters.search.trim().length > 0}
            selectedNodeId={selectedNodeId}
            onSelectNode={setSelectedNodeId}
            layoutDirection="RIGHT"
            layoutRequest={layoutRequest}
            resetRequest={resetRequest}
            fitRequest={fitRequest}
            focusRequest={focusRequest}
            onResetFilters={onResetFilters}
            filtersActive={hasActiveGraphFilters(effectiveFilters)}
          />
        </div>

        {selectedNode ? (
          <aside className="absolute inset-y-0 right-0 z-30 w-[320px] border-l border-border bg-sidebar shadow-2xl xl:static xl:z-auto xl:shadow-none">
            <FileDetailsPanel
              node={selectedNode}
              edges={graph.edges}
              cycle={selectedCycle}
              onClose={() => setSelectedNodeId(null)}
              onFocus={() =>
                setFocusRequest({ nodeId: selectedNode.id, token: Date.now() })
              }
              onOpenInExplorer={() => openInExplorer(selectedNode.path)}
              onSelectNode={setSelectedNodeId}
            />
          </aside>
        ) : null}
      </section>

      <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-muted/70">
        <span className="inline-flex items-center gap-1">
          <LayoutGrid className="size-3" aria-hidden="true" />
          layout is in-session only; dragging is not persisted across reloads
        </span>
        <span>·</span>
        <span>
          edges are detected internal imports (importer → imported); external packages
          are excluded
        </span>
      </div>
    </div>
  );
}
