import type { DependencyImportType } from "./dependency-extractor.service.js";

/**
 * Public graph contract. Every node is a real analysed source file and every
 * edge is an import that was found by parsing that file's contents, so the
 * shape here is deliberately explicit about what is real and what is a
 * heuristic.
 */

/** Bumped whenever extraction/resolution semantics change. */
export const GRAPH_PARSER_VERSION = "1.0.0";

/** Bumped whenever the persisted payload shape changes. */
export const GRAPH_SCHEMA_VERSION = "1";

export interface GraphOptions {
  /** When false, test files and their imports are left out of the graph. */
  includeTests: boolean;
}

export const DEFAULT_GRAPH_OPTIONS: GraphOptions = { includeTests: true };

export interface RepositoryGraphNode {
  /** Repository-relative path; also the React Flow node id. */
  id: string;
  path: string;
  name: string;
  directory: string;
  language: string | null;
  size: number | null;
  /** Files that import this file. */
  importCount: number;
  /** Files this file imports. */
  outgoingCount: number;
  exportedSymbols: number;
  isTest: boolean;
  /** Heuristic: nothing imports it and it looks like an application entry. */
  isLikelyEntryPoint: boolean;
  /** Heuristic: nothing imports it and it does not look like an entry point. */
  isPotentialOrphan: boolean;
  /** False when the source text could not be retrieved, so imports are unknown. */
  contentAvailable: boolean;
  parseError: string | null;
}

export interface RepositoryGraphEdgeImport {
  specifier: string;
  /** 1-based line of the statement that produced this import. */
  line: number;
  importType: DependencyImportType;
  symbols: string[];
  isTypeOnly: boolean;
}

export interface RepositoryGraphEdge {
  /** `${source}->${target}`, unique per node pair. */
  id: string;
  source: string;
  target: string;
  /** Every distinct import statement from source to target. */
  imports: RepositoryGraphEdgeImport[];
  /** Every statement on this edge is type-only. */
  isTypeOnly: boolean;
  importTypes: DependencyImportType[];
}

export interface RepositoryGraphUnresolvedImport {
  path: string;
  specifier: string;
  line: number;
  reason: "unresolved" | "outside-root" | "excluded";
}

export interface RepositoryGraphParseFailure {
  path: string;
  message: string;
}

export interface RepositoryGraphStats {
  files: number;
  dependencies: number;
  folders: number;
  entryPoints: number;
  potentialOrphans: number;
  cycleCount: number;
  /** Strongly connected components; each entry lists the involved file paths. */
  circularDependencies: string[][];
  mostImported: Array<{ path: string; incoming: number }>;
  highestOutgoing: Array<{ path: string; outgoing: number }>;
  typeOnlyDependencies: number;
  filesWithoutContent: number;
  parseFailures: RepositoryGraphParseFailure[];
  unresolvedInternalImports: RepositoryGraphUnresolvedImport[];
}

export interface RepositoryGraph {
  nodes: RepositoryGraphNode[];
  edges: RepositoryGraphEdge[];
  stats: RepositoryGraphStats;
}

export interface RepositoryGraphResponse extends RepositoryGraph {
  repository: {
    id: string;
    fullName: string;
    branch: string;
    defaultBranch: string | null;
    lastCommitSha: string | null;
    lastCommitAt: string | null;
  };
  analysisId: string;
  analyzedAt: string | null;
  version: string;
  parserVersion: string;
  schemaVersion: string;
  options: GraphOptions;
  cacheStatus: "hit" | "generated";
  generatedAt: string;
  /** True when the analysis had more source files than the graph limit. */
  truncated: boolean;
  skippedFiles: number;
}

export interface RepositoryGraphQuery {
  analysisId?: string | undefined;
  includeTests?: boolean | undefined;
}
