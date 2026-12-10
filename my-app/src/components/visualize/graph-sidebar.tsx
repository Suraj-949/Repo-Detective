"use client";

import {
  ArrowDownToLine,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  FileCode2,
  Filter,
  FlaskConical,
  FolderTree,
  RefreshCw,
  Search,
  Target,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { RepositoryGraphNode, RepositoryGraphStats } from "@/lib/api/types";
import {
  buildGraphFolderTree,
  type GraphFilterState,
  type GraphFolderTreeNode,
} from "@/lib/explore/graph";
import { badgeClass, inputClass, subtleButtonClass } from "@/components/explore/ui";

interface GraphSidebarProps {
  nodes: RepositoryGraphNode[];
  filters: GraphFilterState;
  cycleNodeIds: ReadonlySet<string>;
  stats: RepositoryGraphStats;
  visibleCount: number;
  totalCount: number;
  selectedNodeId: string | null;
  onChange: (patch: Partial<GraphFilterState>) => void;
  onReset: () => void;
  onSelectNode: (nodeId: string) => void;
}

function TogglePill({
  active,
  onClick,
  icon: Icon,
  label,
  title,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof Filter;
  label: string;
  title: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-colors ${
        active
          ? "border-accent/60 bg-accent/15 text-foreground"
          : "border-border/70 bg-background/70 text-muted hover:border-border hover:text-foreground"
      }`}
    >
      <Icon className="size-3" aria-hidden="true" />
      {label}
    </button>
  );
}

function fileTone(node: RepositoryGraphNode, inCycle: boolean): string {
  if (inCycle) {
    return "text-amber-300/90";
  }
  if (node.isLikelyEntryPoint) {
    return "text-emerald-300/80";
  }
  if (node.isPotentialOrphan) {
    return "text-muted";
  }
  if (node.isTest) {
    return "text-sky-300/70";
  }
  return "text-muted";
}

function FolderBranch({
  folder,
  depth,
  expanded,
  onToggle,
  activeFolder,
  onFocusFolder,
  onSelectFile,
  selectedNodeId,
  cycleNodeIds,
}: {
  folder: GraphFolderTreeNode;
  depth: number;
  expanded: Set<string>;
  onToggle: (path: string) => void;
  activeFolder: string | null;
  onFocusFolder: (path: string) => void;
  onSelectFile: (nodeId: string) => void;
  selectedNodeId: string | null;
  cycleNodeIds: ReadonlySet<string>;
}) {
  const isRoot = folder.path === "";
  const isOpen = expanded.has(folder.path);
  const isFocused = activeFolder === folder.path;

  if (isRoot) {
    return (
      <div className="space-y-0.5">
        {folder.files.map((file) => (
          <FileRow
            key={file.id}
            node={file}
            depth={0}
            selected={selectedNodeId === file.id}
            inCycle={cycleNodeIds.has(file.id)}
            onSelect={onSelectFile}
          />
        ))}
        {folder.folders.map((child) => (
          <FolderBranch
            key={child.path}
            folder={child}
            depth={0}
            expanded={expanded}
            onToggle={onToggle}
            activeFolder={activeFolder}
            onFocusFolder={onFocusFolder}
            onSelectFile={onSelectFile}
            selectedNodeId={selectedNodeId}
            cycleNodeIds={cycleNodeIds}
          />
        ))}
      </div>
    );
  }

  return (
    <div>
      <div
        className={`group flex items-center gap-1 rounded-md pr-1 ${
          isFocused ? "bg-accent/10" : "hover:bg-surface/70"
        }`}
        style={{ paddingLeft: depth * 10 }}
      >
        <button
          type="button"
          onClick={() => onToggle(folder.path)}
          aria-expanded={isOpen}
          className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left"
        >
          {isOpen ? (
            <ChevronDown className="size-3 shrink-0 text-muted" aria-hidden="true" />
          ) : (
            <ChevronRight className="size-3 shrink-0 text-muted" aria-hidden="true" />
          )}
          <span className="truncate font-mono text-[11px] text-foreground/85">
            {folder.name}/
          </span>
          <span className="ml-auto shrink-0 font-mono text-[10px] text-muted/70">
            {folder.fileCount}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onFocusFolder(folder.path)}
          title={isFocused ? "Clear folder focus" : "Focus this folder in the graph"}
          aria-label={isFocused ? "Clear folder focus" : `Focus folder ${folder.path}`}
          className={`rounded p-0.5 transition-opacity ${
            isFocused
              ? "text-emerald-300 opacity-100"
              : "text-muted opacity-0 hover:text-foreground group-hover:opacity-100"
          }`}
        >
          <Target className="size-3" aria-hidden="true" />
        </button>
      </div>

      {isOpen ? (
        <div>
          {folder.files.map((file) => (
            <FileRow
              key={file.id}
              node={file}
              depth={depth + 1}
              selected={selectedNodeId === file.id}
              inCycle={cycleNodeIds.has(file.id)}
              onSelect={onSelectFile}
            />
          ))}
          {folder.folders.map((child) => (
            <FolderBranch
              key={child.path}
              folder={child}
              depth={depth + 1}
              expanded={expanded}
              onToggle={onToggle}
              activeFolder={activeFolder}
              onFocusFolder={onFocusFolder}
              onSelectFile={onSelectFile}
              selectedNodeId={selectedNodeId}
              cycleNodeIds={cycleNodeIds}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function FileRow({
  node,
  depth,
  selected,
  inCycle,
  onSelect,
}: {
  node: RepositoryGraphNode;
  depth: number;
  selected: boolean;
  inCycle: boolean;
  onSelect: (nodeId: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(node.id)}
      title={node.path}
      className={`flex w-full items-center gap-1.5 rounded-md py-1 pr-1 text-left ${
        selected ? "bg-surface text-foreground" : "text-muted hover:bg-surface/70"
      }`}
      style={{ paddingLeft: depth * 10 + 18 }}
    >
      <FileCode2
        className={`size-3 shrink-0 ${fileTone(node, inCycle)}`}
        aria-hidden="true"
      />
      <span className="truncate font-mono text-[11px]">{node.name}</span>
      <span className="ml-auto shrink-0 font-mono text-[10px] text-muted/60">
        {node.importCount}
      </span>
    </button>
  );
}

export function GraphSidebar({
  nodes,
  filters,
  cycleNodeIds,
  stats,
  visibleCount,
  totalCount,
  selectedNodeId,
  onChange,
  onReset,
  onSelectNode,
}: GraphSidebarProps) {
  const tree = useMemo(() => buildGraphFolderTree(nodes), [nodes]);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set([""]));

  const toggleFolder = (path: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const cycleCount = cycleNodeIds.size;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-3 border-b border-border/70 p-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            value={filters.search}
            onChange={(event) => onChange({ search: event.target.value })}
            placeholder="Search files…"
            aria-label="Search files"
            className={`${inputClass} py-1.5 pr-8 pl-8 text-xs`}
          />
          {filters.search ? (
            <button
              type="button"
              onClick={() => onChange({ search: "" })}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 -translate-y-1/2 text-muted hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-1.5">
          <TogglePill
            active={filters.entryPointsOnly}
            onClick={() => onChange({ entryPointsOnly: !filters.entryPointsOnly })}
            icon={ArrowDownToLine}
            label="Entry points"
            title="Show only files that look like application entry points"
          />
          <TogglePill
            active={filters.orphansOnly}
            onClick={() => onChange({ orphansOnly: !filters.orphansOnly })}
            icon={CircleDashed}
            label="Potential orphans"
            title="Show only files that nothing imports"
          />
          <TogglePill
            active={filters.hideTests}
            onClick={() => onChange({ hideTests: !filters.hideTests })}
            icon={FlaskConical}
            label="Hide tests"
            title="Hide test and spec files"
          />
          <TogglePill
            active={filters.cyclesOnly}
            onClick={() => onChange({ cyclesOnly: !filters.cyclesOnly })}
            icon={RefreshCw}
            label={`Cycles${cycleCount > 0 ? ` (${cycleCount})` : ""}`}
            title="Show only files that participate in a circular dependency"
          />
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="graph-depth" className="font-mono text-[10px] text-muted">
            dependency depth
          </label>
          <select
            id="graph-depth"
            value={String(filters.depth)}
            disabled={!selectedNodeId}
            onChange={(event) =>
              onChange({
                depth:
                  event.target.value === "all"
                    ? "all"
                    : (Number(event.target.value) as 1 | 2 | 3),
              })
            }
            title={
              selectedNodeId
                ? "Limit the graph to files this file imports, N hops away"
                : "Select a file to limit its dependency depth"
            }
            className="ml-auto rounded-md border border-border/80 bg-background/80 px-2 py-1 font-mono text-[10px] text-foreground disabled:opacity-50"
          >
            <option value="all">all</option>
            <option value="1">1 hop</option>
            <option value="2">2 hops</option>
            <option value="3">3 hops</option>
          </select>
        </div>

        {filters.folder ? (
          <div className="flex items-center gap-2">
            <span className={badgeClass}>
              <FolderTree className="mr-1 size-3" aria-hidden="true" />
              <span className="max-w-[150px] truncate font-mono">{filters.folder}</span>
            </span>
            <button
              type="button"
              onClick={() => onChange({ folder: null })}
              className="text-[10px] text-muted underline-offset-2 hover:text-foreground hover:underline"
            >
              clear
            </button>
          </div>
        ) : null}

        <div className="flex items-center justify-between">
          <p className="font-mono text-[10px] text-muted">
            {visibleCount} / {totalCount} files
          </p>
          <button type="button" onClick={onReset} className={`${subtleButtonClass} text-[10px]`}>
            Reset filters
          </button>
        </div>
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-2">
        <FolderBranch
          folder={tree}
          depth={0}
          expanded={expanded}
          onToggle={toggleFolder}
          activeFolder={filters.folder}
          onFocusFolder={(path) =>
            onChange({ folder: filters.folder === path ? null : path })
          }
          onSelectFile={onSelectNode}
          selectedNodeId={selectedNodeId}
          cycleNodeIds={cycleNodeIds}
        />
      </div>

      <div className="space-y-1 border-t border-border/70 p-3 font-mono text-[10px] leading-4 text-muted/80">
        <p>
          {stats.cycleCount} cycle{stats.cycleCount === 1 ? "" : "s"} ·{" "}
          {stats.typeOnlyDependencies} type-only import
          {stats.typeOnlyDependencies === 1 ? "" : "s"}
        </p>
        {stats.filesWithoutContent > 0 ? (
          <p className="text-amber-300/80">
            {stats.filesWithoutContent} file
            {stats.filesWithoutContent === 1 ? "" : "s"} without readable source
          </p>
        ) : null}
        {stats.parseFailures.length > 0 ? (
          <p className="text-amber-300/80">
            {stats.parseFailures.length} file
            {stats.parseFailures.length === 1 ? "" : "s"} could not be parsed
          </p>
        ) : null}
        {stats.unresolvedInternalImports.length > 0 ? (
          <p>
            {stats.unresolvedInternalImports.length} unresolved internal import
            {stats.unresolvedInternalImports.length === 1 ? "" : "s"}
          </p>
        ) : null}
      </div>
    </div>
  );
}
