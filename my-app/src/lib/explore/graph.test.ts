import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  DependencyImportType,
  RepositoryGraphEdge,
  RepositoryGraphNode,
} from "@/lib/api/types";
import {
  buildGraphAdjacency,
  buildGraphFolderTree,
  collectCycleNodeIds,
  collectDependencyDepth,
  DEFAULT_GRAPH_FILTERS,
  describeEdge,
  filterGraph,
  findCycleForNode,
  hasActiveGraphFilters,
  type GraphFilterState,
} from "./graph.ts";

function node(
  path: string,
  overrides: Partial<RepositoryGraphNode> = {},
): RepositoryGraphNode {
  const segments = path.split("/");
  return {
    id: path,
    path,
    name: segments[segments.length - 1] ?? path,
    directory: segments.slice(0, -1).join("/"),
    language: "TypeScript",
    size: 100,
    importCount: 0,
    outgoingCount: 0,
    exportedSymbols: 0,
    isTest: false,
    isLikelyEntryPoint: false,
    isPotentialOrphan: false,
    contentAvailable: true,
    parseError: null,
    ...overrides,
  };
}

function edge(
  source: string,
  target: string,
  overrides: Partial<RepositoryGraphEdge> = {},
): RepositoryGraphEdge {
  return {
    id: `${source}->${target}`,
    source,
    target,
    imports: [
      {
        specifier: `./${target}`,
        line: 1,
        importType: "static" as DependencyImportType,
        symbols: ["default"],
        isTypeOnly: false,
      },
    ],
    isTypeOnly: false,
    importTypes: ["static"],
    ...overrides,
  };
}

function filters(overrides: Partial<GraphFilterState> = {}): GraphFilterState {
  return { ...DEFAULT_GRAPH_FILTERS, ...overrides };
}

describe("buildGraphFolderTree", () => {
  it("groups files by directory and counts recursively", () => {
    const tree = buildGraphFolderTree([
      node("README.md"),
      node("src/index.ts"),
      node("src/app/page.tsx"),
      node("src/app/layout.tsx"),
    ]);

    assert.equal(tree.fileCount, 4);
    assert.deepEqual(
      tree.files.map((file) => file.path),
      ["README.md"],
    );

    const src = tree.folders.find((folder) => folder.path === "src");
    assert.ok(src);
    assert.equal(src.fileCount, 3);
    assert.deepEqual(
      src.files.map((file) => file.path),
      ["src/index.ts"],
    );

    const app = src.folders.find((folder) => folder.path === "src/app");
    assert.ok(app);
    assert.equal(app.fileCount, 2);
    assert.deepEqual(
      app.files.map((file) => file.name),
      ["layout.tsx", "page.tsx"],
    );
  });
});

describe("graph adjacency and dependency depth", () => {
  const edges = [
    edge("src/a.ts", "src/b.ts"),
    edge("src/b.ts", "src/c.ts"),
    edge("src/c.ts", "src/d.ts"),
  ];

  it("indexes incoming and outgoing edges plus undirected neighbours", () => {
    const adjacency = buildGraphAdjacency(edges);

    assert.deepEqual(
      adjacency.outgoing.get("src/a.ts")?.map((item) => item.target),
      ["src/b.ts"],
    );
    assert.deepEqual(
      adjacency.incoming.get("src/b.ts")?.map((item) => item.source),
      ["src/a.ts"],
    );
    assert.deepEqual(
      [...(adjacency.neighbors.get("src/b.ts") ?? [])].sort(),
      ["src/a.ts", "src/c.ts"],
    );
  });

  it("caps traversal at the requested hop count", () => {
    assert.deepEqual([...collectDependencyDepth("src/a.ts", edges, 1)], [
      "src/a.ts",
      "src/b.ts",
    ]);
    assert.deepEqual([...collectDependencyDepth("src/a.ts", edges, 2)], [
      "src/a.ts",
      "src/b.ts",
      "src/c.ts",
    ]);
    assert.deepEqual(collectDependencyDepth("src/a.ts", edges, "all"), new Set([
      "src/a.ts",
      "src/b.ts",
      "src/c.ts",
      "src/d.ts",
    ]));
  });
});

describe("filterGraph", () => {
  const nodes = [
    node("src/auth/login.ts", { importCount: 3 }),
    node("src/auth/session.ts"),
    node("src/auth/login.test.ts", { isTest: true }),
    node("src/index.ts", { isLikelyEntryPoint: true }),
    node("src/orphan.ts", { isPotentialOrphan: true }),
  ];
  const edges = [
    edge("src/index.ts", "src/auth/login.ts"),
    edge("src/auth/login.ts", "src/auth/session.ts"),
    edge("src/auth/login.test.ts", "src/auth/login.ts"),
  ];
  const cycleNodeIds = new Set<string>();

  it("hides tests and drops edges touching them", () => {
    const result = filterGraph(nodes, edges, filters({ hideTests: true }), cycleNodeIds);

    assert.ok(result.nodes.every((item) => !item.isTest));
    assert.ok(result.edges.every((item) => item.source !== "src/auth/login.test.ts"));
  });

  it("keeps only entry points or only potential orphans", () => {
    const entries = filterGraph(
      nodes,
      edges,
      filters({ entryPointsOnly: true }),
      cycleNodeIds,
    );
    assert.deepEqual(entries.nodes.map((item) => item.path), ["src/index.ts"]);

    const orphans = filterGraph(
      nodes,
      edges,
      filters({ orphansOnly: true }),
      cycleNodeIds,
    );
    assert.deepEqual(orphans.nodes.map((item) => item.path), ["src/orphan.ts"]);
  });

  it("limits the graph to a folder subtree", () => {
    const result = filterGraph(nodes, edges, filters({ folder: "src/auth" }), cycleNodeIds);

    assert.deepEqual(
      result.nodes.map((item) => item.path),
      [
        "src/auth/login.test.ts",
        "src/auth/login.ts",
        "src/auth/session.ts",
      ],
    );
    assert.ok(result.edges.every((item) => item.source.startsWith("src/auth/")));
  });

  it("expands search matches with their direct neighbours", () => {
    const result = filterGraph(nodes, edges, filters({ search: "session" }), cycleNodeIds);

    assert.deepEqual(result.matchedIds, new Set(["src/auth/session.ts"]));
    // login.ts imports session.ts, so it is included for context.
    assert.deepEqual(
      result.nodes.map((item) => item.path),
      ["src/auth/login.ts", "src/auth/session.ts"],
    );
    assert.equal(result.totalBeforeSearch, nodes.length);
  });

  it("applies focus depth to the selected node", () => {
    const result = filterGraph(
      nodes,
      edges,
      filters({ focusNodeId: "src/index.ts", depth: 1 }),
      cycleNodeIds,
    );

    const ids = result.nodes.map((item) => item.path).sort();
    assert.deepEqual(ids, ["src/auth/login.ts", "src/index.ts"]);
  });
});

describe("graph helpers", () => {
  it("detects when any filter is active", () => {
    assert.equal(hasActiveGraphFilters(DEFAULT_GRAPH_FILTERS), false);
    assert.equal(hasActiveGraphFilters(filters({ search: "  " })), false);
    assert.equal(hasActiveGraphFilters(filters({ hideTests: true })), true);
    assert.equal(hasActiveGraphFilters(filters({ folder: "src" })), true);
    assert.equal(
      hasActiveGraphFilters(filters({ focusNodeId: "src/a.ts", depth: "all" })),
      false,
    );
  });

  it("collects cycle members and resolves the cycle for a node", () => {
    const cycles = [
      ["src/a.ts", "src/b.ts"],
      ["src/c.ts", "src/d.ts", "src/e.ts"],
    ];

    assert.deepEqual(collectCycleNodeIds(cycles), new Set([
      "src/a.ts",
      "src/b.ts",
      "src/c.ts",
      "src/d.ts",
      "src/e.ts",
    ]));
    assert.deepEqual(findCycleForNode("src/d.ts", cycles), cycles[1]);
    assert.equal(findCycleForNode("src/index.ts", cycles), null);
  });

  it("describes an edge using real import metadata", () => {
    const described = describeEdge(
      edge("src/a.ts", "src/b.ts", {
        imports: [
          {
            specifier: "@/lib/b",
            line: 12,
            importType: "re-export",
            symbols: ["helper"],
            isTypeOnly: true,
          },
        ],
        isTypeOnly: true,
      }),
    );

    assert.match(described, /src\/a\.ts/);
    assert.match(described, /src\/b\.ts/);
    assert.match(described, /re-export \{helper\} from "@\/lib\/b" \(line 12\)/);
    assert.match(described, /\[type-only\]/);
  });
});
