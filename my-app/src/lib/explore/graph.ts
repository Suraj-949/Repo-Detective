import type {
  DependencyImportType,
  RepositoryGraphEdge,
  RepositoryGraphNode,
} from "@/lib/api/types";

/** Pure client-side helpers for the dependency graph view. */

export interface GraphFolderTreeNode {
  name: string;
  path: string;
  folders: GraphFolderTreeNode[];
  files: RepositoryGraphNode[];
  /** Recursive number of files below this folder. */
  fileCount: number;
}

/** Builds a collapsible folder tree out of the flat node list. */
export function buildGraphFolderTree(
  nodes: readonly RepositoryGraphNode[],
): GraphFolderTreeNode {
  const root: GraphFolderTreeNode = {
    name: "",
    path: "",
    folders: [],
    files: [],
    fileCount: 0,
  };
  const folders = new Map<string, GraphFolderTreeNode>([["", root]]);

  function ensureFolder(path: string): GraphFolderTreeNode {
    const existing = folders.get(path);
    if (existing) {
      return existing;
    }

    const parentPath = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
    const parent = ensureFolder(parentPath);
    const folder: GraphFolderTreeNode = {
      name: path.slice(path.lastIndexOf("/") + 1),
      path,
      folders: [],
      files: [],
      fileCount: 0,
    };
    folders.set(path, folder);
    parent.folders.push(folder);
    return folder;
  }

  for (const node of nodes) {
    ensureFolder(node.directory).files.push(node);
  }

  function finalize(folder: GraphFolderTreeNode): number {
    folder.folders.sort((a, b) => a.name.localeCompare(b.name));
    folder.files.sort((a, b) => a.name.localeCompare(b.name));
    let count = folder.files.length;
    for (const child of folder.folders) {
      count += finalize(child);
    }
    folder.fileCount = count;
    return count;
  }

  finalize(root);
  return root;
}

export interface GraphAdjacency {
  incoming: Map<string, RepositoryGraphEdge[]>;
  outgoing: Map<string, RepositoryGraphEdge[]>;
  neighbors: Map<string, Set<string>>;
}

export function buildGraphAdjacency(
  edges: readonly RepositoryGraphEdge[],
): GraphAdjacency {
  const incoming = new Map<string, RepositoryGraphEdge[]>();
  const outgoing = new Map<string, RepositoryGraphEdge[]>();
  const neighbors = new Map<string, Set<string>>();

  const neighbor = (id: string): Set<string> => {
    const existing = neighbors.get(id);
    if (existing) {
      return existing;
    }
    const created = new Set<string>();
    neighbors.set(id, created);
    return created;
  };

  for (const edge of edges) {
    const outgoingForSource = outgoing.get(edge.source) ?? [];
    outgoingForSource.push(edge);
    outgoing.set(edge.source, outgoingForSource);

    const incomingForTarget = incoming.get(edge.target) ?? [];
    incomingForTarget.push(edge);
    incoming.set(edge.target, incomingForTarget);

    neighbor(edge.source).add(edge.target);
    neighbor(edge.target).add(edge.source);
  }

  return { incoming, outgoing, neighbors };
}

export type GraphDepth = 1 | 2 | 3 | "all";

/**
 * Nodes reachable by following outgoing imports from `startId`, capped at
 * `depth` hops. The start node is always included.
 */
export function collectDependencyDepth(
  startId: string,
  edges: readonly RepositoryGraphEdge[],
  depth: GraphDepth,
): Set<string> {
  const visible = new Set<string>([startId]);
  const adjacency = buildGraphAdjacency(edges);
  let frontier = [startId];
  let remaining = depth === "all" ? Number.POSITIVE_INFINITY : depth;

  while (frontier.length > 0 && remaining > 0) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const edge of adjacency.outgoing.get(id) ?? []) {
        if (!visible.has(edge.target)) {
          visible.add(edge.target);
          next.push(edge.target);
        }
      }
    }
    frontier = next;
    remaining -= 1;
  }

  return visible;
}

export function collectCycleNodeIds(cycles: readonly string[][]): Set<string> {
  const ids = new Set<string>();
  for (const cycle of cycles) {
    for (const path of cycle) {
      ids.add(path);
    }
  }
  return ids;
}

export function findCycleForNode(
  nodeId: string,
  cycles: readonly string[][],
): string[] | null {
  return cycles.find((cycle) => cycle.includes(nodeId)) ?? null;
}

export interface GraphFilterState {
  search: string;
  entryPointsOnly: boolean;
  orphansOnly: boolean;
  hideTests: boolean;
  cyclesOnly: boolean;
  /** Repository-relative folder path, or null for the whole repository. */
  folder: string | null;
  focusNodeId: string | null;
  depth: GraphDepth;
}

export const DEFAULT_GRAPH_FILTERS: GraphFilterState = {
  search: "",
  entryPointsOnly: false,
  orphansOnly: false,
  hideTests: false,
  cyclesOnly: false,
  folder: null,
  focusNodeId: null,
  depth: "all",
};

/** True when any filter would hide part of the graph. */
export function hasActiveGraphFilters(filters: GraphFilterState): boolean {
  return (
    filters.search.trim().length > 0 ||
    filters.entryPointsOnly ||
    filters.orphansOnly ||
    filters.hideTests ||
    filters.cyclesOnly ||
    filters.folder !== null ||
    (filters.focusNodeId !== null && filters.depth !== "all")
  );
}

export interface FilteredGraph {
  nodes: RepositoryGraphNode[];
  edges: RepositoryGraphEdge[];
  /** Nodes matching the search term; empty when no search is active. */
  matchedIds: Set<string>;
  cycleNodeIds: Set<string>;
  totalBeforeSearch: number;
}

function inFolder(path: string, folder: string): boolean {
  return path === folder || path.startsWith(`${folder}/`);
}

export function filterGraph(
  nodes: readonly RepositoryGraphNode[],
  edges: readonly RepositoryGraphEdge[],
  filters: GraphFilterState,
  cycleNodeIds: ReadonlySet<string>,
): FilteredGraph {
  let visible = nodes.slice();

  if (filters.hideTests) {
    visible = visible.filter((node) => !node.isTest);
  }
  if (filters.entryPointsOnly) {
    visible = visible.filter((node) => node.isLikelyEntryPoint);
  }
  if (filters.orphansOnly) {
    visible = visible.filter((node) => node.isPotentialOrphan);
  }
  if (filters.cyclesOnly) {
    visible = visible.filter((node) => cycleNodeIds.has(node.id));
  }

  if (filters.folder) {
    const folder = filters.folder;
    visible = visible.filter((node) => inFolder(node.path, folder));
  }

  if (filters.focusNodeId && filters.depth !== "all") {
    const depthIds = collectDependencyDepth(filters.focusNodeId, edges, filters.depth);
    visible = visible.filter((node) => depthIds.has(node.id));
  }

  const totalBeforeSearch = visible.length;
  const trimmedSearch = filters.search.trim().toLowerCase();
  const matchedIds = new Set<string>();

  if (trimmedSearch.length > 0) {
    for (const node of visible) {
      if (
        node.path.toLowerCase().includes(trimmedSearch) ||
        node.name.toLowerCase().includes(trimmedSearch)
      ) {
        matchedIds.add(node.id);
      }
    }

    // Focus mode: show matches plus their immediate neighbours for context.
    const visibleIds = new Set(visible.map((node) => node.id));
    const searchIds = new Set(matchedIds);
    for (const edge of edges) {
      if (matchedIds.has(edge.source) && visibleIds.has(edge.target)) {
        searchIds.add(edge.target);
      }
      if (matchedIds.has(edge.target) && visibleIds.has(edge.source)) {
        searchIds.add(edge.source);
      }
    }
    visible = visible.filter((node) => searchIds.has(node.id));
  }

  const nodeIds = new Set(visible.map((node) => node.id));
  const visibleEdges = edges.filter(
    (edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target),
  );

  visible.sort((a, b) => a.path.localeCompare(b.path));

  return {
    nodes: visible,
    edges: visibleEdges,
    matchedIds,
    cycleNodeIds: new Set([...cycleNodeIds].filter((id) => nodeIds.has(id))),
    totalBeforeSearch,
  };
}

export const IMPORT_TYPE_LABELS: Record<DependencyImportType, string> = {
  static: "static import",
  dynamic: "dynamic import()",
  require: "require()",
  "re-export": "re-export",
};

export function describeEdge(edge: RepositoryGraphEdge): string {
  const statements = edge.imports
    .map((entry) => {
      const symbols = entry.symbols.length > 0 ? ` {${entry.symbols.join(", ")}}` : "";
      const typeOnly = entry.isTypeOnly ? " [type-only]" : "";
      return `${IMPORT_TYPE_LABELS[entry.importType]}${symbols} from "${entry.specifier}" (line ${entry.line})${typeOnly}`;
    })
    .join("\n");
  return `${edge.source}\n→ ${edge.target}\n\n${statements}`;
}

export function shortPath(path: string, keep = 2): string {
  const segments = path.split("/");
  if (segments.length <= keep) {
    return path;
  }
  return `…/${segments.slice(-keep).join("/")}`;
}
