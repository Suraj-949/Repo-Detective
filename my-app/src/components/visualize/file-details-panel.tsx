"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Copy,
  Crosshair,
  ExternalLink,
  FileCode2,
  RefreshCw,
  TriangleAlert,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { RepositoryGraphEdge, RepositoryGraphNode } from "@/lib/api/types";
import { IMPORT_TYPE_LABELS, shortPath } from "@/lib/explore/graph";
import { formatBytes } from "@/lib/format";
import { badgeClass, secondaryButtonClass, subtleButtonClass } from "@/components/explore/ui";

interface FileDetailsPanelProps {
  node: RepositoryGraphNode;
  edges: RepositoryGraphEdge[];
  cycle: string[] | null;
  onClose: () => void;
  onFocus: () => void;
  onOpenInExplorer: () => void;
  onSelectNode: (nodeId: string) => void;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="font-mono text-[10px] tracking-wide text-muted uppercase">{label}</dt>
      <dd className="text-right font-mono text-[11px] text-foreground/90">{value}</dd>
    </div>
  );
}

function EdgeList({
  title,
  icon: Icon,
  edges,
  direction,
  onSelectNode,
}: {
  title: string;
  icon: typeof ArrowUpRight;
  edges: RepositoryGraphEdge[];
  direction: "incoming" | "outgoing";
  onSelectNode: (nodeId: string) => void;
}) {
  return (
    <section className="space-y-1.5">
      <h3 className="flex items-center gap-1.5 font-mono text-[10px] tracking-wide text-muted uppercase">
        <Icon className="size-3" aria-hidden="true" />
        {title} ({edges.length})
      </h3>
      {edges.length === 0 ? (
        <p className="font-mono text-[11px] text-muted/70">
          {direction === "incoming"
            ? "Nothing imports this file."
            : "This file has no detected internal imports."}
        </p>
      ) : (
        <ul className="space-y-1">
          {edges.map((edge) => {
            const other = direction === "incoming" ? edge.source : edge.target;
            return (
              <li key={edge.id}>
                <button
                  type="button"
                  onClick={() => onSelectNode(other)}
                  title={other}
                  className="w-full rounded-md border border-border/60 bg-background/60 px-2 py-1.5 text-left transition-colors hover:border-border hover:bg-surface"
                >
                  <span className="flex items-center gap-1.5">
                    <FileCode2 className="size-3 shrink-0 text-muted" aria-hidden="true" />
                    <span className="truncate font-mono text-[11px] text-foreground/90">
                      {shortPath(other, 3)}
                    </span>
                    {edge.isTypeOnly ? (
                      <span className="ml-auto shrink-0 rounded border border-sky-400/30 bg-sky-400/10 px-1 py-0.5 font-mono text-[9px] text-sky-300/80">
                        type
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block truncate font-mono text-[10px] text-muted/75">
                    {edge.imports.length === 1
                      ? `"${edge.imports[0]?.specifier}" line ${edge.imports[0]?.line}`
                      : `${edge.imports.length} import statements`}{" "}
                    ·{" "}
                    {[...new Set(edge.imports.map((entry) => IMPORT_TYPE_LABELS[entry.importType]))]
                      .join(", ")}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function FileDetailsPanel({
  node,
  edges,
  cycle,
  onClose,
  onFocus,
  onOpenInExplorer,
  onSelectNode,
}: FileDetailsPanelProps) {
  const [copied, setCopied] = useState(false);

  const { incoming, outgoing } = useMemo(() => {
    return {
      incoming: edges.filter((edge) => edge.target === node.id),
      outgoing: edges.filter((edge) => edge.source === node.id),
    };
  }, [edges, node.id]);

  const copyPath = async () => {
    try {
      await navigator.clipboard.writeText(node.path);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-start justify-between gap-2 border-b border-border/70 p-3">
        <div className="min-w-0">
          <p className="font-mono text-[10px] tracking-wide text-muted uppercase">
            file details
          </p>
          <h2 className="mt-0.5 truncate text-sm font-semibold text-foreground" title={node.path}>
            {node.name}
          </h2>
          <p className="mt-0.5 break-all font-mono text-[10px] leading-4 text-muted">
            {node.path}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close file details"
          className="rounded-md border border-border/70 p-1 text-muted hover:border-border hover:text-foreground"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        <div className="flex flex-wrap gap-1.5">
          {node.isLikelyEntryPoint ? (
            <span className={badgeClass}>likely entry point</span>
          ) : null}
          {node.isPotentialOrphan ? (
            <span className={badgeClass}>potential orphan</span>
          ) : null}
          {node.isTest ? <span className={badgeClass}>test file</span> : null}
          {cycle ? (
            <span className="inline-flex items-center rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-300/90">
              <RefreshCw className="mr-1 size-3" aria-hidden="true" />
              circular dependency
            </span>
          ) : null}
          {!node.contentAvailable ? (
            <span className="inline-flex items-center rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-300/90">
              <TriangleAlert className="mr-1 size-3" aria-hidden="true" />
              source unavailable
            </span>
          ) : null}
        </div>

        <section>
          <h3 className="mb-1.5 font-mono text-[10px] tracking-wide text-muted uppercase">
            file
          </h3>
          <dl className="space-y-1.5">
            <Row label="language" value={node.language ?? "unknown"} />
            <Row
              label="size"
              value={node.size === null ? "unknown" : formatBytes(node.size)}
            />
            <Row label="imported by" value={String(node.importCount)} />
            <Row label="imports" value={String(node.outgoingCount)} />
            <Row label="exports" value={String(node.exportedSymbols)} />
          </dl>
          {node.parseError ? (
            <p className="mt-2 rounded-md border border-red-500/30 bg-red-500/5 px-2 py-1.5 font-mono text-[10px] leading-4 text-red-300/85">
              Parse error: {node.parseError}
            </p>
          ) : null}
        </section>

        {cycle ? (
          <section className="space-y-1.5">
            <h3 className="font-mono text-[10px] tracking-wide text-muted uppercase">
              cycle members
            </h3>
            <ul className="space-y-1">
              {cycle.map((member) => (
                <li key={member}>
                  <button
                    type="button"
                    onClick={() => onSelectNode(member)}
                    className={`w-full truncate rounded px-1.5 py-1 text-left font-mono text-[10px] ${
                      member === node.id
                        ? "text-amber-300/90"
                        : "text-muted hover:bg-surface hover:text-foreground"
                    }`}
                    title={member}
                  >
                    {member}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <EdgeList
          title="imported by"
          icon={ArrowDownLeft}
          edges={incoming}
          direction="incoming"
          onSelectNode={onSelectNode}
        />
        <EdgeList
          title="imports"
          icon={ArrowUpRight}
          edges={outgoing}
          direction="outgoing"
          onSelectNode={onSelectNode}
        />
      </div>

      <div className="grid grid-cols-2 gap-1.5 border-t border-border/70 p-3">
        <button type="button" onClick={onFocus} className={subtleButtonClass}>
          <Crosshair className="size-3.5" aria-hidden="true" />
          Focus
        </button>
        <button type="button" onClick={copyPath} className={subtleButtonClass}>
          {copied ? (
            <Check className="size-3.5 text-emerald-300" aria-hidden="true" />
          ) : (
            <Copy className="size-3.5" aria-hidden="true" />
          )}
          {copied ? "Copied" : "Copy path"}
        </button>
        <button
          type="button"
          onClick={onOpenInExplorer}
          className={`${secondaryButtonClass} col-span-2`}
        >
          <ExternalLink className="size-3.5" aria-hidden="true" />
          Open in Code Explorer
        </button>
      </div>
    </div>
  );
}
