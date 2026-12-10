"use client";

import {
  BaseEdge,
  EdgeLabelRenderer,
  Handle,
  Position,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
  getBezierPath,
} from "@xyflow/react";
import {
  CircleDashed,
  FileCode2,
  FlaskConical,
  LogIn,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";
import { createContext, memo, useContext, type ReactNode } from "react";
import { describeEdge, IMPORT_TYPE_LABELS } from "@/lib/explore/graph";
import { GRAPH_NODE_HEIGHT, GRAPH_NODE_WIDTH } from "@/lib/explore/graph-layout";
import type { RepositoryGraphEdge, RepositoryGraphNode } from "@/lib/api/types";

export interface GraphNodeData extends Record<string, unknown> {
  graphNode: RepositoryGraphNode;
}

export interface GraphEdgeData extends Record<string, unknown> {
  graphEdge: RepositoryGraphEdge;
}

export type GraphFlowNode = Node<GraphNodeData, "file">;
export type GraphFlowEdge = Edge<GraphEdgeData, "dependency">;

export interface GraphInteraction {
  hoveredNodeId: string | null;
  selectedIds: ReadonlySet<string>;
  /** Nodes that should stay bright (hovered/selected node and its neighbours). */
  focusIds: ReadonlySet<string>;
  /** Edges touching a hovered/selected node. */
  focusEdgeIds: ReadonlySet<string>;
  matchedIds: ReadonlySet<string>;
  searchActive: boolean;
  cycleNodeIds: ReadonlySet<string>;
  hoveredEdgeId: string | null;
}

const EMPTY_SET: ReadonlySet<string> = new Set();

const EMPTY_INTERACTION: GraphInteraction = {
  hoveredNodeId: null,
  selectedIds: EMPTY_SET,
  focusIds: EMPTY_SET,
  focusEdgeIds: EMPTY_SET,
  matchedIds: EMPTY_SET,
  searchActive: false,
  cycleNodeIds: EMPTY_SET,
  hoveredEdgeId: null,
};

export const GraphInteractionContext =
  createContext<GraphInteraction>(EMPTY_INTERACTION);

export function useGraphInteraction(): GraphInteraction {
  return useContext(GraphInteractionContext);
}

export function GraphInteractionProvider({
  value,
  children,
}: {
  value: GraphInteraction;
  children: ReactNode;
}) {
  return (
    <GraphInteractionContext.Provider value={value}>
      {children}
    </GraphInteractionContext.Provider>
  );
}

const EDGE_COLORS = {
  default: "#454b56",
  focused: "#2f9e68",
  typeOnly: "#4b5563",
  cycle: "#d97706",
  dimmed: "#2a2d33",
};

function Badge({
  icon: Icon,
  label,
  tone = "muted",
}: {
  icon: typeof LogIn;
  label: string;
  tone?: "muted" | "accent" | "warning" | "danger";
}) {
  const toneClass =
    tone === "accent"
      ? "text-emerald-300/90"
      : tone === "warning"
        ? "text-amber-300/90"
        : tone === "danger"
          ? "text-red-300/90"
          : "text-muted";
  return (
    <span title={label} className={`inline-flex items-center ${toneClass}`}>
      <Icon className="size-3" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export const GraphFileNode = memo(function GraphFileNode({
  data,
  selected,
}: NodeProps<GraphFlowNode>) {
  const node = data.graphNode;
  const interaction = useGraphInteraction();

  const isHovered = interaction.hoveredNodeId === node.id;
  const focusActive = interaction.focusIds.size > 0;
  const dimmed =
    (focusActive && !interaction.focusIds.has(node.id)) ||
    (interaction.searchActive && !interaction.matchedIds.has(node.id));
  const inCycle = interaction.cycleNodeIds.has(node.id);

  const borderClass = isHovered
    ? "border-emerald-400/70"
    : selected
      ? "border-foreground/70"
      : inCycle
        ? "border-amber-500/60"
        : "border-border/90";

  return (
    <div
      style={{
        width: GRAPH_NODE_WIDTH,
        height: GRAPH_NODE_HEIGHT,
        opacity: dimmed ? 0.28 : 1,
      }}
      className={`group relative flex flex-col rounded-lg border bg-surface/95 text-left shadow-[0_6px_18px_rgba(0,0,0,0.35)] transition-[opacity,border-color] duration-150 ${borderClass}`}
    >
      <Handle
        type="target"
        position={Position.Left}
        isConnectable={false}
        className="!h-2 !w-2 !border-0 !bg-border"
      />

      <div className="flex min-w-0 flex-1 items-center gap-2 px-2.5">
        <FileCode2
          className={`size-3.5 shrink-0 ${inCycle ? "text-amber-300/80" : "text-emerald-300/70"}`}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12px] font-medium text-foreground">{node.name}</p>
          <p className="truncate font-mono text-[10px] leading-4 text-muted/90">
            {node.directory || "./"}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-border/60 px-2.5 py-1 font-mono text-[10px] text-muted">
        <span title="Files importing this file">in {node.importCount}</span>
        <span className="text-border" aria-hidden="true">
          |
        </span>
        <span title="Files this file imports">out {node.outgoingCount}</span>
        <span className="ml-auto flex items-center gap-1.5">
          {node.isLikelyEntryPoint ? (
            <Badge icon={LogIn} label="Likely entry point" tone="accent" />
          ) : null}
          {node.isPotentialOrphan ? (
            <Badge icon={CircleDashed} label="Potential orphan" tone="warning" />
          ) : null}
          {node.isTest ? <Badge icon={FlaskConical} label="Test file" /> : null}
          {inCycle ? <Badge icon={RefreshCw} label="Circular dependency" tone="warning" /> : null}
          {node.parseError ? (
            <Badge
              icon={TriangleAlert}
              label={`Could not parse: ${node.parseError}`}
              tone="danger"
            />
          ) : null}
          {!node.contentAvailable ? (
            <Badge
              icon={TriangleAlert}
              label="Source content unavailable, imports not analysed"
            />
          ) : null}
        </span>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        isConnectable={false}
        className="!h-2 !w-2 !border-0 !bg-border"
      />
    </div>
  );
});

export const GraphDependencyEdge = memo(function GraphDependencyEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  data,
}: EdgeProps<GraphFlowEdge>) {
  const interaction = useGraphInteraction();
  const edge = data?.graphEdge;

  const [path, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    curvature: 0.25,
  });

  const searchDimmed =
    interaction.searchActive &&
    !interaction.matchedIds.has(source) &&
    !interaction.matchedIds.has(target);
  const focusDimmed =
    interaction.focusEdgeIds.size > 0 && !interaction.focusEdgeIds.has(id);
  const dimmed = searchDimmed || focusDimmed;

  const inCycle =
    interaction.cycleNodeIds.has(source) && interaction.cycleNodeIds.has(target);
  const focused = interaction.focusEdgeIds.has(id);
  const typeOnly = edge?.isTypeOnly ?? false;

  const stroke = dimmed
    ? EDGE_COLORS.dimmed
    : focused
      ? EDGE_COLORS.focused
      : inCycle
        ? EDGE_COLORS.cycle
        : typeOnly
          ? EDGE_COLORS.typeOnly
          : EDGE_COLORS.default;

  const hovered = interaction.hoveredEdgeId === id;

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        interactionWidth={16}
        style={{
          stroke,
          strokeWidth: focused || hovered ? 2 : 1.4,
          strokeDasharray: typeOnly ? "5 4" : undefined,
          opacity: dimmed ? 0.35 : hovered || focused ? 1 : 0.85,
          transition: "opacity 140ms ease, stroke 140ms ease",
        }}
      />
      {hovered && edge ? (
        <EdgeLabelRenderer>
          <div
            className="pointer-events-none absolute z-50 max-w-[420px] rounded-md border border-border bg-background/95 px-2.5 py-2 font-mono text-[10px] leading-4 whitespace-pre-wrap text-muted shadow-xl"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
          >
            <p className="mb-1 text-foreground">
              {edge.source} → {edge.target}
            </p>
            {edge.imports.map((entry, index) => (
              <p key={`${entry.specifier}-${entry.line}-${index}`}>
                <span className="text-emerald-300/80">
                  {IMPORT_TYPE_LABELS[entry.importType]}
                </span>{" "}
                <span className="text-foreground/90">&quot;{entry.specifier}&quot;</span>{" "}
                <span className="text-muted/70">line {entry.line}</span>
                {entry.isTypeOnly ? <span className="text-sky-300/80"> type-only</span> : null}
              </p>
            ))}
          </div>
        </EdgeLabelRenderer>
      ) : null}
      <title>{edge ? describeEdge(edge) : ""}</title>
    </>
  );
});

export const GRAPH_NODE_TYPES = { file: GraphFileNode };
export const GRAPH_EDGE_TYPES = { dependency: GraphDependencyEdge };
