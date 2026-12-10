"use client";

import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  FileImage,
  FileText,
  Folder,
  FolderOpen,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { RepositoryTreeNode } from "@/lib/api/types";
import { formatBytes } from "@/lib/format";

function FileIcon({ node }: { node: RepositoryTreeNode }) {
  if (node.isBinary) {
    return <FileImage className="size-4 shrink-0 text-muted" aria-hidden="true" />;
  }
  if (node.language) {
    return <FileCode2 className="size-4 shrink-0 text-muted" aria-hidden="true" />;
  }
  return <FileText className="size-4 shrink-0 text-muted" aria-hidden="true" />;
}

function collectFolderPaths(node: RepositoryTreeNode, paths: Set<string>) {
  if (node.type !== "DIRECTORY") {
    return;
  }
  paths.add(node.path);
  for (const child of node.children ?? []) {
    collectFolderPaths(child, paths);
  }
}

function initialExpanded(root: RepositoryTreeNode): Set<string> {
  const expanded = new Set<string>([root.path]);
  for (const child of root.children ?? []) {
    if (child.type === "DIRECTORY") {
      expanded.add(child.path);
    }
  }
  return expanded;
}

interface TreeRowProps {
  node: RepositoryTreeNode;
  depth: number;
  expanded: Set<string>;
  selectedPath: string | null;
  selectedFolder: string | null;
  highlightedPaths: Set<string>;
  onToggle: (path: string) => void;
  onSelectFile: (path: string) => void;
  onSelectFolder: (path: string) => void;
}

function TreeRow({
  node,
  depth,
  expanded,
  selectedPath,
  selectedFolder,
  highlightedPaths,
  onToggle,
  onSelectFile,
  onSelectFolder,
}: TreeRowProps) {
  const isDirectory = node.type === "DIRECTORY";
  const children = node.children ?? [];
  const canExpand = isDirectory && children.length > 0;
  const isExpanded = isDirectory && canExpand && expanded.has(node.path);
  const highlighted = highlightedPaths.has(node.path);

  return (
    <li>
      <div
        className={`flex items-center gap-1.5 py-0.5 pr-2 ${
          isDirectory && selectedFolder === node.path
            ? "bg-accent/[0.12]"
            : !isDirectory && selectedPath === node.path
              ? "bg-accent/[0.12]"
              : "hover:bg-background"
        }`}
        style={{ paddingLeft: `${depth * 15 + 6}px` }}
      >
        {canExpand ? (
          <button
            type="button"
            onClick={() => onToggle(node.path)}
            aria-expanded={isExpanded}
            aria-label={`${isExpanded ? "Collapse" : "Expand"} ${node.name}`}
            className="inline-flex size-5 shrink-0 items-center justify-center text-muted transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
          >
            {isExpanded ? (
              <ChevronDown className="size-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="size-3.5" aria-hidden="true" />
            )}
          </button>
        ) : (
          <span className="size-5 shrink-0" aria-hidden="true" />
        )}

        <button
          type="button"
          onClick={() => {
            if (isDirectory) {
              onSelectFolder(node.path);
              if (canExpand) {
                onToggle(node.path);
              }
            } else {
              onSelectFile(node.path);
            }
          }}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded text-left focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
        >
          {isDirectory ? (
            isExpanded ? (
              <FolderOpen className="size-4 shrink-0 text-muted" aria-hidden="true" />
            ) : (
              <Folder className="size-4 shrink-0 text-muted" aria-hidden="true" />
            )
          ) : (
            <FileIcon node={node} />
          )}

          <span
            className={`truncate font-mono text-[11px] ${
              isDirectory ? "font-medium text-foreground" : "text-muted"
            }`}
          >
            {node.name}
          </span>

          {highlighted ? (
            <span className="shrink-0 border border-accent/40 bg-accent/10 px-1 py-0.5 font-mono text-[8px] tracking-wide text-accent-soft uppercase">
              key
            </span>
          ) : null}

          {!isDirectory && node.language ? (
            <span className="ml-1 hidden shrink-0 border border-border px-1 py-0.5 font-mono text-[9px] text-muted sm:inline">
              {node.language}
            </span>
          ) : null}
        </button>

        <span className="shrink-0 font-mono text-[9px] text-muted">
          {isDirectory
            ? `${children.length}`
            : node.size !== null && node.size !== undefined
              ? formatBytes(node.size)
              : ""}
        </span>
      </div>

      {isExpanded ? (
        <ul>
          {children.map((child) => (
            <TreeRow
              key={child.path || child.name}
              node={child}
              depth={depth + 1}
              expanded={expanded}
              selectedPath={selectedPath}
              selectedFolder={selectedFolder}
              highlightedPaths={highlightedPaths}
              onToggle={onToggle}
              onSelectFile={onSelectFile}
              onSelectFolder={onSelectFolder}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

interface ExplorerTreeProps {
  root: RepositoryTreeNode;
  selectedPath?: string | null;
  selectedFolder?: string | null;
  highlightedPaths?: Set<string>;
  expandAll?: boolean;
  onSelectFile: (path: string) => void;
  onSelectFolder: (path: string) => void;
  emptyMessage?: string;
}

export function ExplorerTree({
  root,
  selectedPath = null,
  selectedFolder = null,
  highlightedPaths,
  expandAll = false,
  onSelectFile,
  onSelectFolder,
  emptyMessage = "No files match the current filter.",
}: ExplorerTreeProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => initialExpanded(root));
  const highlights = useMemo(() => highlightedPaths ?? new Set<string>(), [highlightedPaths]);
  const allFolders = useMemo(() => {
    const next = new Set<string>();
    collectFolderPaths(root, next);
    return next;
  }, [root]);
  const visibleExpanded = expandAll ? allFolders : expanded;

  function handleToggle(path: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }

  if (!root.children || root.children.length === 0) {
    return (
      <p className="p-4 font-mono text-[11px] text-muted">{emptyMessage}</p>
    );
  }

  return (
    <ul className="scrollbar-thin max-h-[620px] overflow-auto py-1">
      <TreeRow
        node={{ ...root, name: root.name || "Repository root" }}
        depth={0}
        expanded={visibleExpanded}
        selectedPath={selectedPath}
        selectedFolder={selectedFolder}
        highlightedPaths={highlights}
        onToggle={handleToggle}
        onSelectFile={onSelectFile}
        onSelectFolder={onSelectFolder}
      />
    </ul>
  );
}
