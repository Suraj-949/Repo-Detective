"use client";

import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  SelectionMode,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from "@xyflow/react";
import { Loader2, PanelLeftClose } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { computeGraphLayout, type GraphLayoutDirection } from "@/lib/explore/graph-layout";
import type { RepositoryGraphEdge, RepositoryGraphNode } from "@/lib/api/types";
import {
  GraphInteractionProvider,
  GRAPH_EDGE_TYPES,
  GRAPH_NODE_TYPES,
  type GraphFlowEdge,
  type GraphFlowNode,
  type GraphNodeData,
  type GraphInteraction,
} from "./graph-elements";

interface GraphCanvasProps {
  nodes: RepositoryGraphNode[];
  edges: RepositoryGraphEdge[];
  cycles: string[][];
  cycleNodeIds: ReadonlySet<string>;
  matchedIds: ReadonlySet<string>;
  searchActive: boolean;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  layoutDirection: GraphLayoutDirection;
  /** Increment to recompute the auto layout. */
  layoutRequest: number;
  /** Increment to restore the last auto layout positions. */
  resetRequest: number;
  /** Increment to fit the viewport around all visible nodes. */
  fitRequest: number;
  /** Latest explicit "focus this file" request from the details panel. */
  focusRequest: { nodeId: string; token: number } | null;
  onResetFilters: () => void;
  filtersActive: boolean;
}

const EMPTY_SELECTION: ReadonlySet<string> = new Set();

function nodeColor(node: GraphFlowNode): string {
  const data = node.data as GraphNodeData;
  const graphNode = data.graphNode;
  if (graphNode.isTest) {
    return "#3b3f46";
  }
  if (graphNode.isLikelyEntryPoint) {
    return "#2f9e68";
  }
  if (graphNode.isPotentialOrphan) {
    return "#6b7280";
  }
  return "#454b56";
}

export function GraphCanvas({
  nodes,
  edges,
  cycles,
  cycleNodeIds,
  matchedIds,
  searchActive,
  selectedNodeId,
  onSelectNode,
  layoutDirection,
  layoutRequest,
  resetRequest,
  fitRequest,
  focusRequest,
  onResetFilters,
  filtersActive,
}: GraphCanvasProps) {
  const { fitView } = useReactFlow();
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState<GraphFlowNode>([]);
  const [flowEdges, setFlowEdges, onEdgesChange] = useEdgesState<GraphFlowEdge>([]);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(EMPTY_SELECTION);
  const [completedLayoutToken, setCompletedLayoutToken] = useState<string | null>(null);

  const autoPositions = useRef(new Map<string, { x: number; y: number }>());
  const selectedRef = useRef<ReadonlySet<string>>(EMPTY_SELECTION);
  const layoutRun = useRef(0);
  const signature = useMemo(
    () =>
      [
        layoutDirection,
        ...nodes
          .map(
            (node) =>
              `${node.id}~${node.importCount}~${node.outgoingCount}~${
                node.contentAvailable ? 1 : 0
              }~${node.parseError ? 1 : 0}`,
          )
          .sort(),
        "::",
        ...edges.map((edge) => edge.id).sort(),
      ].join("|"),
    [layoutDirection, nodes, edges],
  );
  const previousSignature = useRef("");
  const layoutToken = `${signature}::${layoutRequest}`;
  const layouting = nodes.length > 0 && completedLayoutToken !== layoutToken;

  useEffect(() => {
    selectedRef.current = selectedIds;
  }, [selectedIds]);

  // Selection coming from outside the canvas (sidebar tree / details focus)
  // opens that node and brings it into view without disturbing box-selection.
  useEffect(() => {
    if (!selectedNodeId || selectedRef.current.has(selectedNodeId)) {
      return;
    }
    setFlowNodes((current) =>
      current.map((node) => ({ ...node, selected: node.id === selectedNodeId })),
    );
    setSelectedIds(new Set([selectedNodeId]));
    window.requestAnimationFrame(() => {
      void fitView({
        nodes: [{ id: selectedNodeId }],
        padding: 1.6,
        duration: 300,
        maxZoom: 1.15,
      });
    });
  }, [selectedNodeId, setFlowNodes, fitView]);

  const applyLayout = useCallback(
    (positions: Map<string, { x: number; y: number }>, focusViewport: boolean) => {
      setFlowNodes((current) => {
        const selectedNow = new Set([
          ...selectedRef.current,
          ...current.filter((node) => node.selected).map((node) => node.id),
        ]);
        return nodes.map((node) => ({
          id: node.id,
          type: "file" as const,
          position: positions.get(node.id) ?? { x: 0, y: 0 },
          data: { graphNode: node },
          selected: selectedNow.has(node.id),
        }));
      });
      if (focusViewport) {
        window.requestAnimationFrame(() => {
          void fitView({ padding: 0.18, duration: 260, maxZoom: 1.1 });
        });
      }
    },
    [fitView, nodes, setFlowNodes],
  );

  // Recompute layout when the visible graph or direction changes, or when the
  // header's Auto Layout button asks for it.
  useEffect(() => {
    const run = layoutRun.current + 1;
    layoutRun.current = run;
    const changed = signature !== previousSignature.current;
    previousSignature.current = signature;

    if (nodes.length === 0) {
      autoPositions.current = new Map();
      setFlowNodes([]);
      setFlowEdges([]);
      return;
    }

    const currentToken = layoutToken;
    void computeGraphLayout({ nodes, edges }, layoutDirection)
      .then((result) => {
        if (layoutRun.current !== run) {
          return;
        }
        autoPositions.current = result.positions;
        applyLayout(result.positions, changed || layoutRequest > 0);
        setCompletedLayoutToken(currentToken);
      })
      .catch(() => {
        if (layoutRun.current === run) {
          setCompletedLayoutToken(currentToken);
        }
      });
    // Only structural inputs should retrigger the layout.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, layoutRequest]);

  // Edge objects carry the parsed import metadata and per-type arrow colour.
  useEffect(() => {
    setFlowEdges(
      edges.map((edge) => {
        const typeOnly = edge.isTypeOnly;
        const inCycle = cycleNodeIds.has(edge.source) && cycleNodeIds.has(edge.target);
        const color = inCycle ? "#d97706" : typeOnly ? "#6b7280" : "#454b56";
        return {
          id: edge.id,
          type: "dependency" as const,
          source: edge.source,
          target: edge.target,
          data: { graphEdge: edge },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color,
            width: 14,
            height: 14,
          },
        };
      }),
    );
  }, [edges, cycleNodeIds, setFlowEdges]);

  useEffect(() => {
    if (resetRequest === 0) {
      return;
    }
    if (nodes.length === 0) {
      return;
    }
    applyLayout(autoPositions.current, false);
    window.requestAnimationFrame(() => {
      void fitView({ padding: 0.18, duration: 260, maxZoom: 1.1 });
    });
  }, [resetRequest, applyLayout, fitView, nodes.length]);

  useEffect(() => {
    if (fitRequest === 0) {
      return;
    }
    window.requestAnimationFrame(() => {
      void fitView({ padding: 0.18, duration: 260, maxZoom: 1.1 });
    });
  }, [fitRequest, fitView]);

  // "Focus" in the details panel zooms to one file, even if it was already
  // selected (clicking it again would otherwise be a no-op).
  useEffect(() => {
    if (!focusRequest) {
      return;
    }
    window.requestAnimationFrame(() => {
      void fitView({
        nodes: [{ id: focusRequest.nodeId }],
        padding: 2.2,
        duration: 300,
        maxZoom: 1.2,
      });
    });
  }, [focusRequest, fitView]);

  const handleSelectionChange = useCallback(
    ({ nodes: selected }: { nodes: GraphFlowNode[] }) => {
      const ids = new Set(selected.map((node) => node.id));
      setSelectedIds(ids);
      const last = selected[selected.length - 1];
      onSelectNode(last ? last.id : null);
    },
    [onSelectNode],
  );

  const focus = useMemo(() => {
    const base = new Set<string>();
    if (hoveredNodeId) {
      base.add(hoveredNodeId);
    }
    for (const id of selectedIds) {
      base.add(id);
    }
    for (const id of base) {
      const cycle = cycles.find((group) => group.includes(id));
      if (cycle) {
        for (const member of cycle) {
          base.add(member);
        }
      }
    }

    if (base.size === 0) {
      return { ids: EMPTY_SELECTION, edgeIds: EMPTY_SELECTION };
    }

    const ids = new Set(base);
    const edgeIds = new Set<string>();
    for (const edge of edges) {
      const touchesSource = base.has(edge.source);
      const touchesTarget = base.has(edge.target);
      if (touchesSource) {
        ids.add(edge.target);
      }
      if (touchesTarget) {
        ids.add(edge.source);
      }
      if (touchesSource || touchesTarget) {
        edgeIds.add(edge.id);
      }
    }
    return { ids, edgeIds };
  }, [hoveredNodeId, selectedIds, edges, cycles]);

  const interaction: GraphInteraction = useMemo(
    () => ({
      hoveredNodeId,
      selectedIds,
      focusIds: focus.ids,
      focusEdgeIds: focus.edgeIds,
      matchedIds,
      searchActive,
      cycleNodeIds,
      hoveredEdgeId,
    }),
    [
      hoveredNodeId,
      selectedIds,
      focus.ids,
      focus.edgeIds,
      matchedIds,
      searchActive,
      cycleNodeIds,
      hoveredEdgeId,
    ],
  );

  return (
    <div className="relative h-full w-full">
      <GraphInteractionProvider value={interaction}>
        <ReactFlow<GraphFlowNode, GraphFlowEdge>
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={GRAPH_NODE_TYPES}
          edgeTypes={GRAPH_EDGE_TYPES}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onSelectionChange={handleSelectionChange}
          onNodeMouseEnter={(_, node) => setHoveredNodeId(node.id)}
          onNodeMouseLeave={() => setHoveredNodeId(null)}
          onNodeClick={(_, node) => onSelectNode(node.id)}
          onEdgeMouseEnter={(_, edge) => setHoveredEdgeId(edge.id)}
          onEdgeMouseLeave={() => setHoveredEdgeId(null)}
          onPaneClick={() => {
            setHoveredNodeId(null);
            onSelectNode(null);
          }}
          nodesConnectable={false}
          nodesDraggable
          elementsSelectable
          deleteKeyCode={null}
          edgesReconnectable={false}
          selectionMode={SelectionMode.Partial}
          multiSelectionKeyCode={["Meta", "Control"]}
          zoomOnScroll
          minZoom={0.08}
          maxZoom={2}
          onlyRenderVisibleElements={nodes.length > 300}
          proOptions={{ hideAttribution: true }}
          defaultEdgeOptions={{ type: "dependency" }}
          aria-label="Repository dependency graph"
          className="!bg-background"
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={22}
            size={1}
            color="#24272b"
          />
          <Controls showInteractive={false} className="!border !border-border !bg-surface" />
          <MiniMap
            pannable
            zoomable
            nodeColor={(node) => nodeColor(node as GraphFlowNode)}
            maskColor="rgba(4,5,6,0.72)"
            nodeStrokeWidth={0}
            className="!border !border-border !bg-background"
            style={{ width: 150, height: 96 }}
          />
          <Panel
            position="top-left"
            className="!m-3 rounded-md border border-border/80 bg-background/85 px-2.5 py-2 font-mono text-[10px] leading-4 text-muted backdrop-blur"
          >
            <p className="mb-1 text-foreground/85">Legend</p>
            <p>
              <span className="text-emerald-300/90">■</span> likely entry point
            </p>
            <p>
              <span className="text-amber-300/90">◆</span> cycle member
            </p>
            <p>
              <span className="text-muted">■</span> potential orphan
            </p>
            <p>
              <span className="text-muted">- - -</span> type-only import
            </p>
            <p className="mt-1 text-muted/70">drag to pan · wheel to zoom</p>
            <p className="text-muted/70">shift + drag to box-select</p>
          </Panel>
        </ReactFlow>
      </GraphInteractionProvider>

      {layouting ? (
        <div className="pointer-events-none absolute top-3 right-3 z-20 flex items-center gap-2 rounded-md border border-border bg-background/90 px-2.5 py-1.5 font-mono text-[10px] text-muted">
          <Loader2 className="size-3 animate-spin" aria-hidden="true" />
          computing layout…
        </div>
      ) : null}

      {nodes.length === 0 ? (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-background/80 p-6 text-center">
          <PanelLeftClose className="size-5 text-muted" aria-hidden="true" />
          <p className="text-sm text-foreground">No files match the current filters</p>
          <p className="max-w-sm font-mono text-[11px] leading-5 text-muted">
            {filtersActive
              ? "Clear the sidebar filters to see the full dependency graph."
              : "This analysis contains no JavaScript or TypeScript source files."}
          </p>
          {filtersActive ? (
            <button
              type="button"
              onClick={onResetFilters}
              className="mt-1 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground hover:border-foreground/40"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
