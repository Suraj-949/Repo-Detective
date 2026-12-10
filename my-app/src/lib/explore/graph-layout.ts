import type { XYPosition } from "@xyflow/react";

/**
 * ELK.js auto-layout. The bundled build is imported lazily so the layout engine
 * is only loaded when the Visualize page actually renders a graph.
 */

export const GRAPH_NODE_WIDTH = 236;
export const GRAPH_NODE_HEIGHT = 66;

export type GraphLayoutDirection = "DOWN" | "RIGHT";

export interface GraphLayoutInput {
  nodes: ReadonlyArray<{ id: string }>;
  edges: ReadonlyArray<{ id: string; source: string; target: string }>;
}

export interface GraphLayoutResult {
  positions: Map<string, XYPosition>;
  width: number;
  height: number;
}

interface ElkChild {
  id: string;
  width: number;
  height: number;
  x?: number;
  y?: number;
}

interface ElkEdge {
  id: string;
  sources: string[];
  targets: string[];
}

interface ElkGraph {
  id: string;
  layoutOptions?: Record<string, string>;
  children?: ElkChild[];
  edges?: ElkEdge[];
}

interface ElkInstance {
  layout(graph: ElkGraph): Promise<ElkGraph>;
}

let elkPromise: Promise<ElkInstance> | null = null;

async function getElk(): Promise<ElkInstance> {
  elkPromise ??= import("elkjs/lib/elk.bundled.js").then((module) => {
    const Constructor = module.default as unknown as new () => ElkInstance;
    return new Constructor();
  });
  return elkPromise;
}

export async function computeGraphLayout(
  input: GraphLayoutInput,
  direction: GraphLayoutDirection = "RIGHT",
): Promise<GraphLayoutResult> {
  if (input.nodes.length === 0) {
    return { positions: new Map(), width: 0, height: 0 };
  }

  const elk = await getElk();

  const graph = await elk.layout({
    id: "repository-graph",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": direction,
      "elk.spacing.nodeNode": "28",
      "elk.layered.spacing.nodeNodeBetweenLayers": "96",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "elk.edgeRouting": "SPLINES",
      // Keep isolated files from being spread across a giant row.
      "elk.separateConnectedComponents": "true",
      "elk.spacing.componentComponent": "64",
      "elk.padding": "[top=24,left=24,bottom=24,right=24]",
    },
    children: input.nodes.map((node) => ({
      id: node.id,
      width: GRAPH_NODE_WIDTH,
      height: GRAPH_NODE_HEIGHT,
    })),
    edges: input.edges.map((edge) => ({
      id: edge.id,
      sources: [edge.source],
      targets: [edge.target],
    })),
  });

  const positions = new Map<string, XYPosition>();
  for (const child of graph.children ?? []) {
    positions.set(child.id, { x: child.x ?? 0, y: child.y ?? 0 });
  }

  let width = 0;
  let height = 0;
  for (const position of positions.values()) {
    width = Math.max(width, position.x + GRAPH_NODE_WIDTH);
    height = Math.max(height, position.y + GRAPH_NODE_HEIGHT);
  }

  return { positions, width, height };
}
