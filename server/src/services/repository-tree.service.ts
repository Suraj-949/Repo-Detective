import type { GitHubTreeEntry } from "./github.service.js";
import {
  detectLanguage,
  getExtension,
  getFileName,
  hasBinaryExtension,
  isExcludedRepositoryPath,
} from "../utils/repository-file.js";

export type RepositoryNodeType = "FILE" | "DIRECTORY";

export interface PersistableTreeNode {
  path: string;
  name: string;
  extension: string | null;
  type: RepositoryNodeType;
  size: number | null;
  language: string | null;
  isBinary: boolean;
}

export interface PreparedTree {
  nodes: PersistableTreeNode[];
  truncated: boolean;
  excludedCount: number;
  submoduleCount: number;
}

export interface TreeSourceRow {
  path: string;
  name: string;
  type: RepositoryNodeType;
  size: number | null;
  extension: string | null;
  language: string | null;
  isBinary: boolean;
}

export interface RepositoryTreeNode {
  name: string;
  path: string;
  type: RepositoryNodeType;
  size?: number | null;
  extension?: string | null;
  language?: string | null;
  isBinary?: boolean;
  children?: RepositoryTreeNode[];
}



// Validates whether a given path is suitable for persistence in the repository tree. 
// It checks for length constraints, leading/trailing slashes, null characters, backslashes, 
// and ensures that each segment of the path is valid (not empty, not "." or "..").
function isPersistablePath(path: string): boolean {
  if (path.length === 0 || path.length > 1024) return false;
  if (path.startsWith("/") || path.endsWith("/")) return false;
  if (path.includes("\0") || path.includes("\\")) return false;

  const segments = path.split("/");
  return segments.every((segment) => segment.length > 0 && segment !== "." && segment !== "..");
}






/**
 * Filters a raw GitHub tree into persistable metadata rows. Directory entries
 * are kept so empty folders and structure remain browsable; binary files keep
 * metadata only and never receive content.
 */
export function prepareTreeNodes(
  entries: readonly GitHubTreeEntry[],
  maxNodes: number,
): PreparedTree {
  const nodes: PersistableTreeNode[] = [];
  const seenPaths = new Set<string>();
  let excludedCount = 0;
  let submoduleCount = 0;
  let truncated = false;

  const sortedEntries = [...entries].sort((a, b) => a.path.localeCompare(b.path));

  for (const entry of sortedEntries) {
    if (nodes.length >= maxNodes) {
      truncated = true;
      break;
    }

    if (entry.type === "commit") {
      submoduleCount += 1;
      continue;
    }

    if (!isPersistablePath(entry.path)) {
      excludedCount += 1;
      continue;
    }

    const type: RepositoryNodeType = entry.type === "tree" ? "DIRECTORY" : "FILE";

    if (isExcludedRepositoryPath(entry.path, type)) {
      excludedCount += 1;
      continue;
    }

    if (seenPaths.has(entry.path)) {
      continue;
    }
    seenPaths.add(entry.path);

    const name = getFileName(entry.path);

    if (type === "DIRECTORY") {
      nodes.push({
        path: entry.path,
        name,
        extension: null,
        type,
        size: null,
        language: null,
        isBinary: false,
      });
      continue;
    }

    const extension = getExtension(name);
    nodes.push({
      path: entry.path,
      name,
      extension,
      type,
      size: entry.size,
      language: detectLanguage(entry.path),
      isBinary: hasBinaryExtension(entry.path),
    });
  }

  return { nodes, truncated, excludedCount, submoduleCount };
}





// Compares two repository tree nodes for sorting purposes. 
// Directories are prioritized over files, and nodes are sorted alphabetically by name (case-insensitive). 
// If names are identical, paths are used as a tiebreaker.
function compareNodes(a: RepositoryTreeNode, b: RepositoryTreeNode): number {
  if (a.type !== b.type) {
    return a.type === "DIRECTORY" ? -1 : 1;
  }
  const byName = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  return byName !== 0 ? byName : a.path.localeCompare(b.path);
}







/**
 * Builds a nested tree from flat file/directory rows. Parent directories that
 * were filtered out upstream are materialized implicitly so every file remains
 * reachable.
 */
export function buildRepositoryTree(
  rows: readonly TreeSourceRow[],
  rootName: string,
  maxDepth?: number,
): { root: RepositoryTreeNode; nodeCount: number } {
  const root: RepositoryTreeNode = {
    name: rootName,
    path: "",
    type: "DIRECTORY",
    children: [],
  };

  const byPath = new Map<string, RepositoryTreeNode>([["", root]]);

  const ensureDirectory = (path: string): RepositoryTreeNode => {
    const existing = byPath.get(path);
    if (existing) {
      return existing;
    }

    const segments = path.split("/");
    const name = segments[segments.length - 1] ?? path;
    const parentPath = segments.slice(0, -1).join("/");
    const parent = ensureDirectory(parentPath);

    const directory: RepositoryTreeNode = {
      name,
      path,
      type: "DIRECTORY",
      children: [],
    };

    byPath.set(path, directory);
    parent.children?.push(directory);
    return directory;
  };

  const sortedRows = [...rows].sort((a, b) => {
    const depthDelta = a.path.split("/").length - b.path.split("/").length;
    return depthDelta !== 0 ? depthDelta : a.path.localeCompare(b.path);
  });

  for (const row of sortedRows) {
    const segments = row.path.split("/");
    const parentPath = segments.slice(0, -1).join("/");
    const parent = ensureDirectory(parentPath);

    if (row.type === "DIRECTORY") {
      const existing = byPath.get(row.path);
      if (existing) {
        existing.name = row.name;
      } else {
        const directory: RepositoryTreeNode = {
          name: row.name,
          path: row.path,
          type: "DIRECTORY",
          children: [],
        };
        byPath.set(row.path, directory);
        parent.children?.push(directory);
      }
      continue;
    }

    const file: RepositoryTreeNode = {
      name: row.name,
      path: row.path,
      type: "FILE",
      size: row.size,
      extension: row.extension,
      language: row.language,
      isBinary: row.isBinary,
    };

    byPath.set(row.path, file);
    parent.children?.push(file);
  }

  const sortRecursively = (node: RepositoryTreeNode): void => {
    if (!node.children) return;
    node.children.sort(compareNodes);
    for (const child of node.children) {
      sortRecursively(child);
    }
  };

  sortRecursively(root);

  let nodeCount = 0;

  const prune = (node: RepositoryTreeNode, depth: number): void => {
    nodeCount += 1;

    if (!node.children) {
      return;
    }

    if (maxDepth !== undefined && depth >= maxDepth) {
      delete node.children;
      return;
    }

    for (const child of node.children) {
      prune(child, depth + 1);
    }
  };

  prune(root, 0);

  return { root, nodeCount };
}
