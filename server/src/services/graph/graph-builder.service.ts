import {
  extractFileDependencies,
  isGraphSourcePath,
  type DependencyImportType,
} from "./dependency-extractor.service.js";
import {
  buildFileIndex,
  dirnameOf,
  looksLikeInternalSpecifier,
  resolveDependency,
  type ModuleResolutionConfig,
} from "./dependency-resolver.service.js";
import type {
  GraphOptions,
  RepositoryGraph,
  RepositoryGraphEdge,
  RepositoryGraphEdgeImport,
  RepositoryGraphNode,
  RepositoryGraphParseFailure,
  RepositoryGraphUnresolvedImport,
} from "./graph.types.js";

/**
 * Pure graph construction: file metadata + source text in, nodes/edges/stats
 * out. No database, network, or filesystem access happens here so the whole
 * pipeline is unit-testable.
 */

export interface GraphBuildFile {
  path: string;
  language: string | null;
  size: number | null;
  /** Source text, or null when it could not be retrieved. */
  content: string | null;
}

export interface GraphBuildInput {
  /** Files already filtered to the included language set and capped in count. */
  files: readonly GraphBuildFile[];
  resolution: ModuleResolutionConfig;
  options: GraphOptions;
}

/** Directories whose contents are generated/vendored rather than authored. */
const EXCLUDED_PATH_SEGMENTS: ReadonlySet<string> = new Set([
  "node_modules",
  "bower_components",
  "jspm_packages",
  "dist",
  "build",
  "out",
  "coverage",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".output",
  ".vercel",
  ".netlify",
  ".turbo",
  ".cache",
  ".git",
  "vendor",
  "__generated__",
  "generated",
]);

const EXCLUDED_FILE_SUFFIXES = [".min.js", ".min.jsx", ".min.mjs", ".min.cjs"];

const TEST_DIRECTORY_NAMES: ReadonlySet<string> = new Set([
  "__tests__",
  "__mocks__",
  "test",
  "tests",
  "spec",
  "specs",
  "e2e",
  "cypress",
  "playwright",
]);

/** File names that very likely act as an application entry point. */
const LIKELY_ENTRY_BASENAMES: ReadonlySet<string> = new Set([
  "index",
  "main",
  "app",
  "server",
  "client",
  "cli",
  "bootstrap",
  "program",
  "worker",
  "entry",
  "start",
  "page",
  "layout",
  "route",
  "middleware",
  "instrumentation",
  "proxy",
  "handler",
  "mod",
]);

export function isExcludedGraphPath(path: string): boolean {
  const segments = path.split("/");
  const fileName = segments[segments.length - 1] ?? path;

  // Any directory in the path being a dependency/build folder excludes the file.
  for (let index = 0; index < segments.length - 1; index += 1) {
    const segment = (segments[index] ?? "").toLowerCase();
    if (EXCLUDED_PATH_SEGMENTS.has(segment)) {
      return true;
    }
  }

  const lowerName = fileName.toLowerCase();
  if (EXCLUDED_FILE_SUFFIXES.some((suffix) => lowerName.endsWith(suffix))) {
    return true;
  }
  if (lowerName.endsWith(".d.ts")) {
    return true;
  }

  return false;
}

export function isTestFilePath(path: string): boolean {
  const segments = path.split("/");
  const fileName = segments[segments.length - 1] ?? path;
  const lowerName = fileName.toLowerCase();

  for (let index = 0; index < segments.length - 1; index += 1) {
    if (TEST_DIRECTORY_NAMES.has((segments[index] ?? "").toLowerCase())) {
      return true;
    }
  }

  return (
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(lowerName) ||
    /[.-](test|spec)\.[cm]?[jt]sx?$/.test(lowerName) ||
    lowerName === "setup-tests.ts" ||
    lowerName === "setup-tests.tsx"
  );
}

function baseNameOf(path: string): string {
  const segments = path.split("/");
  return segments[segments.length - 1] ?? path;
}

function stemOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

export function isLikelyEntryPointPath(path: string): boolean {
  const fileName = baseNameOf(path);
  const stem = stemOf(fileName).toLowerCase();
  if (LIKELY_ENTRY_BASENAMES.has(stem)) {
    return true;
  }
  // Files directly at the repository root are plausible entry points/scripts.
  return !path.includes("/");
}

interface StronglyConnectedComponentOptions {
  nodeIds: readonly string[];
  adjacency: ReadonlyMap<string, readonly string[]>;
}

/**
 * Iterative Tarjan SCC. Iterative rather than recursive so a very deep import
 * chain cannot blow the call stack.
 */
function findStronglyConnectedComponents({
  nodeIds,
  adjacency,
}: StronglyConnectedComponentOptions): string[][] {
  let nextIndex = 0;
  const indices = new Map<string, number>();
  const lowLinks = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const components: string[][] = [];

  interface Frame {
    node: string;
    children: readonly string[];
    cursor: number;
  }

  for (const start of nodeIds) {
    if (indices.has(start)) {
      continue;
    }

    const frames: Frame[] = [];

    const visit = (node: string): void => {
      indices.set(node, nextIndex);
      lowLinks.set(node, nextIndex);
      nextIndex += 1;
      stack.push(node);
      onStack.add(node);
      frames.push({ node, children: adjacency.get(node) ?? [], cursor: 0 });
    };

    visit(start);

    while (frames.length > 0) {
      const frame = frames[frames.length - 1];
      if (!frame) {
        break;
      }

      if (frame.cursor < frame.children.length) {
        const child = frame.children[frame.cursor];
        frame.cursor += 1;

        if (child === undefined) {
          continue;
        }

        if (!indices.has(child)) {
          visit(child);
          continue;
        }

        if (onStack.has(child)) {
          const childIndex = indices.get(child);
          if (childIndex !== undefined) {
            lowLinks.set(frame.node, Math.min(lowLinks.get(frame.node) ?? 0, childIndex));
          }
        }
        continue;
      }

      frames.pop();
      const nodeIndex = indices.get(frame.node) ?? 0;
      const nodeLowLink = lowLinks.get(frame.node) ?? 0;

      const parent = frames[frames.length - 1];
      if (parent) {
        lowLinks.set(parent.node, Math.min(lowLinks.get(parent.node) ?? 0, nodeLowLink));
      }

      if (nodeLowLink === nodeIndex) {
        const component: string[] = [];
        for (;;) {
          const popped = stack.pop();
          if (popped === undefined) {
            break;
          }
          onStack.delete(popped);
          component.push(popped);
          if (popped === frame.node) {
            break;
          }
        }
        components.push(component);
      }
    }
  }

  return components;
}

function aggregateEdges(
  edges: Map<string, RepositoryGraphEdge>,
): RepositoryGraphEdge[] {
  return [...edges.values()]
    .map((edge) => ({
      ...edge,
      imports: [...edge.imports].sort((a, b) => a.line - b.line || a.specifier.localeCompare(b.specifier)),
      isTypeOnly: edge.imports.every((entry) => entry.isTypeOnly),
      importTypes: [...new Set(edge.imports.map((entry) => entry.importType))].sort() as DependencyImportType[],
    }))
    .sort((a, b) => a.source.localeCompare(b.source) || a.target.localeCompare(b.target));
}

/**
 * Builds the dependency graph for a set of files. Files without content still
 * become nodes (they provably exist) but contribute no edges and are reported
 * in the stats.
 */
export function buildRepositoryGraph(input: GraphBuildInput): RepositoryGraph {
  const { files, resolution, options } = input;

  const included = files.filter((file) => {
    if (!isGraphSourcePath(file.path) || isExcludedGraphPath(file.path)) {
      return false;
    }
    if (!options.includeTests && isTestFilePath(file.path)) {
      return false;
    }
    return true;
  });

  const index = buildFileIndex(included.map((file) => file.path));

  const nodes: RepositoryGraphNode[] = [];
  const edgeMap = new Map<string, RepositoryGraphEdge>();
  const unresolvedInternalImports: RepositoryGraphUnresolvedImport[] = [];
  const parseFailures: RepositoryGraphParseFailure[] = [];

  let filesWithoutContent = 0;
  let typeOnlyDependencies = 0;

  for (const file of included) {
    const isTest = isTestFilePath(file.path);

    if (file.content === null) {
      filesWithoutContent += 1;
      nodes.push({
        id: file.path,
        path: file.path,
        name: baseNameOf(file.path),
        directory: dirnameOf(file.path),
        language: file.language,
        size: file.size,
        importCount: 0,
        outgoingCount: 0,
        exportedSymbols: 0,
        isTest,
        isLikelyEntryPoint: false,
        isPotentialOrphan: false,
        contentAvailable: false,
        parseError: null,
      });
      continue;
    }

    const extraction = extractFileDependencies(file.path, file.content);
    if (extraction.parseError) {
      parseFailures.push({ path: file.path, message: extraction.parseError });
    }

    const resolvedTargets = new Set<string>();

    for (const dependency of extraction.dependencies) {
      const target = resolveDependency(dependency.specifier, file.path, index, resolution);

      if (!target) {
        if (looksLikeInternalSpecifier(dependency.specifier, resolution)) {
          unresolvedInternalImports.push({
            path: file.path,
            specifier: dependency.specifier,
            line: dependency.line,
            reason: "unresolved",
          });
        }
        continue;
      }

      if (target === file.path) {
        // Self import: keep it as an edge so the cycle is reported honestly.
        resolvedTargets.add(target);
      } else {
        resolvedTargets.add(target);
      }

      const key = `${file.path}\u0000${target}`;
      const existing = edgeMap.get(key);
      const entry: RepositoryGraphEdgeImport = {
        specifier: dependency.specifier,
        line: dependency.line,
        importType: dependency.importType,
        symbols: dependency.symbols,
        isTypeOnly: dependency.isTypeOnly,
      };

      if (existing) {
        // Collapse duplicate statements of the identical specifier on one line.
        const duplicate = existing.imports.some(
          (item) =>
            item.specifier === entry.specifier &&
            item.line === entry.line &&
            item.importType === entry.importType,
        );
        if (!duplicate) {
          existing.imports.push(entry);
        }
      } else {
        edgeMap.set(key, {
          id: `${file.path}->${target}`,
          source: file.path,
          target,
          imports: [entry],
          isTypeOnly: false,
          importTypes: [],
        });
      }

      if (dependency.isTypeOnly) {
        typeOnlyDependencies += 1;
      }
    }

    nodes.push({
      id: file.path,
      path: file.path,
      name: baseNameOf(file.path),
      directory: dirnameOf(file.path),
      language: file.language,
      size: file.size,
      importCount: 0,
      outgoingCount: resolvedTargets.size,
      exportedSymbols: extraction.exportsCount,
      isTest,
      isLikelyEntryPoint: false,
      isPotentialOrphan: false,
      contentAvailable: true,
      parseError: extraction.parseError,
    });
  }

  const edges = aggregateEdges(edgeMap);

  const incoming = new Map<string, number>();
  const outgoing = new Map<string, number>();
  const adjacency = new Map<string, string[]>();

  for (const node of nodes) {
    incoming.set(node.id, 0);
    outgoing.set(node.id, 0);
    adjacency.set(node.id, []);
  }

  for (const edge of edges) {
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
    outgoing.set(edge.source, (outgoing.get(edge.source) ?? 0) + 1);
    adjacency.get(edge.source)?.push(edge.target);
  }

  for (const node of nodes) {
    node.importCount = incoming.get(node.id) ?? 0;
    node.outgoingCount = outgoing.get(node.id) ?? 0;

    const isEntryPoint = node.importCount === 0 && isLikelyEntryPointPath(node.path);
    node.isLikelyEntryPoint = isEntryPoint;
    node.isPotentialOrphan = node.importCount === 0 && !isEntryPoint;
  }

  const components = findStronglyConnectedComponents({
    nodeIds: nodes.map((node) => node.id),
    adjacency,
  }).filter((component) => {
    if (component.length > 1) {
      return true;
    }
    const only = component[0];
    return only !== undefined && (adjacency.get(only) ?? []).includes(only);
  });

  const circularDependencies = components
    .map((component) => [...component].sort((a, b) => a.localeCompare(b)))
    .sort((a, b) => (a[0] ?? "").localeCompare(b[0] ?? ""));

  const mostImported = nodes
    .filter((node) => node.importCount > 0)
    .sort((a, b) => b.importCount - a.importCount || a.path.localeCompare(b.path))
    .slice(0, 5)
    .map((node) => ({ path: node.path, incoming: node.importCount }));

  const highestOutgoing = nodes
    .filter((node) => node.outgoingCount > 0)
    .sort((a, b) => b.outgoingCount - a.outgoingCount || a.path.localeCompare(b.path))
    .slice(0, 5)
    .map((node) => ({ path: node.path, outgoing: node.outgoingCount }));

  const folders = new Set(
    nodes.map((node) => node.directory).filter((directory) => directory.length > 0),
  );

  return {
    nodes: nodes.sort((a, b) => a.path.localeCompare(b.path)),
    edges,
    stats: {
      files: nodes.length,
      dependencies: edges.length,
      folders: folders.size,
      entryPoints: nodes.filter((node) => node.isLikelyEntryPoint).length,
      potentialOrphans: nodes.filter((node) => node.isPotentialOrphan).length,
      cycleCount: circularDependencies.length,
      circularDependencies,
      mostImported,
      highestOutgoing,
      typeOnlyDependencies,
      filesWithoutContent,
      parseFailures,
      unresolvedInternalImports,
    },
  };
}
