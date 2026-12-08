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
import { useState } from "react";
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

interface TreeRowProps {
  node: RepositoryTreeNode;
  depth: number;
  expanded: Set<string>;
  onToggle: (path: string) => void;
}

function TreeRow({ node, depth, expanded, onToggle }: TreeRowProps) {
  const isDirectory = node.type === "DIRECTORY";
  const children = node.children ?? [];
  const canExpand = isDirectory && children.length > 0;
  const isExpanded = isDirectory && canExpand && expanded.has(node.path);

  return (
    <li>
      <div
        className="flex items-center gap-1.5 py-1 pr-2 text-sm hover:bg-background"
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
      >
        {canExpand ? (
          <button
            type="button"
            onClick={() => onToggle(node.path)}
            aria-expanded={isExpanded}
            aria-label={`${isExpanded ? "Collapse" : "Expand"} ${node.name}`}
            className="inline-flex size-4 shrink-0 items-center justify-center text-muted transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
          >
            {isExpanded ? (
              <ChevronDown className="size-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="size-3.5" aria-hidden="true" />
            )}
          </button>
        ) : (
          <span className="size-4 shrink-0" aria-hidden="true" />
        )}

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
          className={`truncate ${
            isDirectory ? "font-medium text-foreground" : "text-muted"
          }`}
        >
          {node.name}
        </span>

        {!isDirectory && node.language ? (
          <span className="ml-2 hidden shrink-0 border border-border px-1.5 py-0.5 text-[10px] text-muted sm:inline">
            {node.language}
          </span>
        ) : null}

        <span className="ml-auto shrink-0 text-[11px] text-muted">
          {isDirectory
            ? `${children.length} ${children.length === 1 ? "item" : "items"}`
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
              onToggle={onToggle}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function RepositoryTree({ root }: { root: RepositoryTreeNode }) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set([""]));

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
      <p className="p-4 text-sm text-muted">
        No files or directories were stored for this analysis.
      </p>
    );
  }

  return (
    <ul className="scrollbar-thin max-h-[640px] overflow-auto py-1">
      <TreeRow
        node={{ ...root, name: root.name || "Repository root" }}
        depth={0}
        expanded={expanded}
        onToggle={handleToggle}
      />
    </ul>
  );
}
