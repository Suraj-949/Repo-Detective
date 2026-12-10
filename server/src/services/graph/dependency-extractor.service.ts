import { parse } from "@babel/parser";
import type { ParserPlugin } from "@babel/parser";

/**
 * AST-based dependency extraction for JavaScript and TypeScript source files.
 *
 * The parser is @babel/parser (the TypeScript compiler API is not usable in
 * this project's TypeScript 7 installation). Repository source code is never
 * executed; it is only parsed as text.
 */

export type DependencyImportType = "static" | "dynamic" | "require" | "re-export";

export interface ExtractedDependency {
  specifier: string;
  importType: DependencyImportType;
  /** Imported/exported symbols. `default` and `*` are used for default/namespace. */
  symbols: string[];
  isTypeOnly: boolean;
  /** 1-based source line of the import statement. */
  line: number;
}

export interface FileExtraction {
  dependencies: ExtractedDependency[];
  exportsCount: number;
  parseError: string | null;
}

export const GRAPH_SOURCE_EXTENSIONS = [
  "ts",
  "tsx",
  "mts",
  "cts",
  "js",
  "jsx",
  "mjs",
  "cjs",
] as const;

export type GraphSourceExtension = (typeof GRAPH_SOURCE_EXTENSIONS)[number];

const SOURCE_EXTENSION_SET: ReadonlySet<string> = new Set(GRAPH_SOURCE_EXTENSIONS);

export function isGraphSourcePath(path: string): boolean {
  const fileName = path.split("/").pop() ?? path;
  if (isDeclarationFileName(fileName)) {
    return false;
  }
  const lastDot = fileName.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === fileName.length - 1) {
    return false;
  }
  return SOURCE_EXTENSION_SET.has(fileName.slice(lastDot + 1).toLowerCase());
}

/** `*.d.ts` and friends only declare types; they contain no imports to chart. */
function isDeclarationFileName(fileName: string): boolean {
  return /\.d\.[cm]?ts$/i.test(fileName);
}

export function getGraphSourceExtension(path: string): GraphSourceExtension | null {
  const fileName = path.split("/").pop() ?? path;
  if (isDeclarationFileName(fileName)) {
    return null;
  }
  const lastDot = fileName.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === fileName.length - 1) {
    return null;
  }
  const extension = fileName.slice(lastDot + 1).toLowerCase();
  return SOURCE_EXTENSION_SET.has(extension) ? (extension as GraphSourceExtension) : null;
}

function pluginsForExtension(extension: GraphSourceExtension | null): ParserPlugin[] {
  const plugins: ParserPlugin[] = ["decorators-legacy"];

  if (extension === "ts" || extension === "tsx" || extension === "mts" || extension === "cts") {
    plugins.push("typescript");
    if (extension === "tsx") {
      plugins.push("jsx");
    }
  } else {
    plugins.push("jsx");
  }

  return plugins;
}

interface AstNode {
  type: string;
  [key: string]: unknown;
}

function isNode(value: unknown): value is AstNode {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { type?: unknown }).type === "string"
  );
}

function lineOf(node: AstNode): number {
  const loc = node.loc;
  if (typeof loc === "object" && loc !== null) {
    const start = (loc as { start?: { line?: unknown } }).start;
    if (start && typeof start.line === "number" && start.line > 0) {
      return start.line;
    }
  }
  return 0;
}

function stringLiteralValue(node: unknown): string | null {
  if (!isNode(node)) {
    return null;
  }
  const value = node["value"];
  return typeof value === "string" ? value : null;
}

/**
 * Depth-first traversal of the AST. Babel nodes are plain objects without
 * parent pointers, so a generic walk is sufficient and avoids another
 * dependency on @babel/traverse.
 */
function walk(node: unknown, visit: (node: AstNode) => void): void {
  if (Array.isArray(node)) {
    for (const child of node) {
      walk(child, visit);
    }
    return;
  }

  if (!isNode(node)) {
    return;
  }

  visit(node);

  for (const key of Object.keys(node)) {
    if (
      key === "loc" ||
      key === "start" ||
      key === "end" ||
      key === "leadingComments" ||
      key === "trailingComments" ||
      key === "innerComments"
    ) {
      continue;
    }
    const value = node[key];
    if (typeof value === "object" && value !== null) {
      walk(value, visit);
    }
  }
}

function symbolName(node: unknown): string | null {
  if (!isNode(node)) {
    return null;
  }
  const name = node["name"];
  if (typeof name === "string") {
    return name;
  }
  const value = node["value"];
  return typeof value === "string" ? value : null;
}

function readImportDeclaration(node: AstNode): ExtractedDependency | null {
  const specifier = stringLiteralValue(node["source"]);
  if (!specifier) {
    return null;
  }

  const rawSpecifiers = Array.isArray(node["specifiers"]) ? node["specifiers"] : [];
  const symbols: string[] = [];
  let valueSpecifiers = 0;

  for (const rawSpecifier of rawSpecifiers) {
    if (!isNode(rawSpecifier)) {
      continue;
    }

    const kind = rawSpecifier["importKind"];
    if (kind !== "type") {
      valueSpecifiers += 1;
    }

    switch (rawSpecifier.type) {
      case "ImportDefaultSpecifier": {
        const local = symbolName(rawSpecifier["local"]);
        symbols.push(local ?? "default");
        break;
      }
      case "ImportNamespaceSpecifier": {
        const local = symbolName(rawSpecifier["local"]);
        symbols.push(local ? `* as ${local}` : "*");
        break;
      }
      case "ImportSpecifier": {
        const imported = symbolName(rawSpecifier["imported"]) ?? symbolName(rawSpecifier["local"]);
        if (imported) {
          symbols.push(imported);
        }
        break;
      }
      default:
        break;
    }
  }

  const declaredTypeOnly = node["importKind"] === "type";
  const isTypeOnly =
    declaredTypeOnly || (rawSpecifiers.length > 0 && valueSpecifiers === 0);

  return {
    specifier,
    importType: "static",
    symbols: symbols.length === 0 ? ["(side-effect)"] : symbols,
    isTypeOnly,
    line: lineOf(node),
  };
}

function readExportDeclaration(node: AstNode): ExtractedDependency | null {
  const specifier = stringLiteralValue(node["source"]);
  if (!specifier) {
    return null;
  }

  const symbols: string[] = [];
  const rawSpecifiers = Array.isArray(node["specifiers"]) ? node["specifiers"] : [];

  for (const rawSpecifier of rawSpecifiers) {
    if (!isNode(rawSpecifier)) {
      continue;
    }
    const local = symbolName(rawSpecifier["local"]);
    if (local) {
      symbols.push(local);
    }
  }

  if (symbols.length === 0) {
    symbols.push("*");
  }

  return {
    specifier,
    importType: "re-export",
    symbols,
    isTypeOnly: node["exportKind"] === "type",
    line: lineOf(node),
  };
}

function readCallExpression(node: AstNode): ExtractedDependency | null {
  const callee = node["callee"];
  const args = Array.isArray(node["arguments"]) ? node["arguments"] : [];
  const firstArgument = args[0];

  if (isNode(callee) && callee.type === "Import") {
    const specifier = stringLiteralValue(firstArgument);
    if (!specifier) {
      return null;
    }
    return {
      specifier,
      importType: "dynamic",
      symbols: ["(dynamic)"],
      isTypeOnly: false,
      line: lineOf(node),
    };
  }

  if (isNode(callee) && callee.type === "Identifier" && callee["name"] === "require") {
    const specifier = stringLiteralValue(firstArgument);
    if (!specifier) {
      return null;
    }
    return {
      specifier,
      importType: "require",
      symbols: ["(require)"],
      isTypeOnly: false,
      line: lineOf(node),
    };
  }

  return null;
}

function countExports(node: AstNode): number {
  switch (node.type) {
    case "ExportDefaultDeclaration":
      return 1;
    case "ExportAllDeclaration":
      return 1;
    case "ExportNamedDeclaration": {
      const declaration = node["declaration"];
      const specifiers = Array.isArray(node["specifiers"]) ? node["specifiers"] : [];
      if (declaration) {
        return 1;
      }
      return Math.max(1, specifiers.length > 0 ? 1 : 0);
    }
    default:
      return 0;
  }
}

function countCommonJsExports(node: AstNode): number {
  if (node.type !== "AssignmentExpression") {
    return 0;
  }

  const left = node["left"];
  if (!isNode(left) || left.type !== "MemberExpression") {
    return 0;
  }

  const object = left["object"];
  if (isNode(object) && object.type === "Identifier" && object["name"] === "module") {
    return left["property"] && symbolName(left["property"]) === "exports" ? 1 : 0;
  }

  if (isNode(object) && object.type === "Identifier" && object["name"] === "exports") {
    return 1;
  }

  return 0;
}

/**
 * Parses one source file and returns every internal-looking import/export
 * specifier plus an export count. Parse failures are reported, never thrown:
 * one malformed file must not break the whole graph.
 */
export function extractFileDependencies(path: string, source: string): FileExtraction {
  const extension = getGraphSourceExtension(path);

  let program: unknown;
  try {
    const result = parse(source, {
      sourceType: "unambiguous",
      allowReturnOutsideFunction: true,
      allowAwaitOutsideFunction: true,
      allowUndeclaredExports: true,
      errorRecovery: false,
      plugins: pluginsForExtension(extension),
    });
    program = result.program;
  } catch (error) {
    const message = error instanceof Error ? error.message.split("\n")[0] : "parse failed";
    return { dependencies: [], exportsCount: 0, parseError: message ?? "parse failed" };
  }

  const dependencies: ExtractedDependency[] = [];
  let exportsCount = 0;

  walk(program, (node) => {
    switch (node.type) {
      case "ImportDeclaration": {
        const dependency = readImportDeclaration(node);
        if (dependency) {
          dependencies.push(dependency);
        }
        break;
      }
      case "ExportNamedDeclaration":
      case "ExportAllDeclaration": {
        const dependency = readExportDeclaration(node);
        if (dependency) {
          dependencies.push(dependency);
        }
        exportsCount += countExports(node);
        break;
      }
      case "ExportDefaultDeclaration":
      case "TSExportAssignment": {
        exportsCount += 1;
        break;
      }
      case "CallExpression": {
        const dependency = readCallExpression(node);
        if (dependency) {
          dependencies.push(dependency);
        }
        break;
      }
      case "TSImportEqualsDeclaration": {
        const reference = node["moduleReference"];
        if (isNode(reference) && reference.type === "TSExternalModuleReference") {
          const specifier = stringLiteralValue(reference["expression"]);
          if (specifier) {
            dependencies.push({
              specifier,
              importType: "require",
              symbols: ["(import-equals)"],
              isTypeOnly: node["importKind"] === "type",
              line: lineOf(node),
            });
          }
        }
        break;
      }
      case "AssignmentExpression": {
        exportsCount += countCommonJsExports(node);
        break;
      }
      default:
        break;
    }
  });

  return { dependencies, exportsCount, parseError: null };
}
