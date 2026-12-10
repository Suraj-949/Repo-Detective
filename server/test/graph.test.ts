import assert from "node:assert/strict";
import { test } from "node:test";
import { extractFileDependencies, isGraphSourcePath } from "../src/services/graph/dependency-extractor.service.js";
import {
  buildFileIndex,
  DEFAULT_RESOLUTION_CONFIG,
  looksLikeInternalSpecifier,
  parseModuleResolutionConfig,
  resolveDependency,
} from "../src/services/graph/dependency-resolver.service.js";
import {
  buildRepositoryGraph,
  isExcludedGraphPath,
  isLikelyEntryPointPath,
  isTestFilePath,
  type GraphBuildFile,
} from "../src/services/graph/graph-builder.service.js";
import { buildGraphCacheKey, computeRepositoryVersion } from "../src/services/graph/graph-cache.service.js";
import { DEFAULT_GRAPH_OPTIONS } from "../src/services/graph/graph.types.js";

function file(path: string, content: string | null): GraphBuildFile {
  return { path, content, language: null, size: content === null ? null : content.length };
}

function build(files: GraphBuildFile[], includeTests = true) {
  return buildRepositoryGraph({
    files,
    resolution: DEFAULT_RESOLUTION_CONFIG,
    options: { ...DEFAULT_GRAPH_OPTIONS, includeTests },
  });
}

// ---------------------------------------------------------------------------
// Extraction
// ---------------------------------------------------------------------------

test("extractor records every import form from one file", () => {
  const source = `
import def from "./default";
import { a, b as c } from "./named";
import * as ns from "./namespace";
import "./side-effect";
import type { T } from "./types";
import { type U, value } from "./mixed";
export { x } from "./re-export";
export * from "./export-all";
export type { Y } from "./type-only";
const lazy = () => import("./dynamic");
const cjs = require("./commonjs");
import eq = require("./import-equals");
`;
  const result = extractFileDependencies("src/entry.ts", source);
  assert.equal(result.parseError, null);

  const specifiers = result.dependencies.map((dependency) => dependency.specifier);
  assert.deepEqual(specifiers, [
    "./default",
    "./named",
    "./namespace",
    "./side-effect",
    "./types",
    "./mixed",
    "./re-export",
    "./export-all",
    "./type-only",
    "./dynamic",
    "./commonjs",
    "./import-equals",
  ]);

  const bySpecifier = new Map(result.dependencies.map((entry) => [entry.specifier, entry]));
  assert.deepEqual(bySpecifier.get("./named")?.symbols, ["a", "b"]);
  assert.equal(bySpecifier.get("./side-effect")?.symbols[0], "(side-effect)");
  assert.equal(bySpecifier.get("./types")?.isTypeOnly, true);
  assert.equal(bySpecifier.get("./mixed")?.isTypeOnly, false);
  assert.equal(bySpecifier.get("./dynamic")?.importType, "dynamic");
  assert.equal(bySpecifier.get("./commonjs")?.importType, "require");
  assert.equal(bySpecifier.get("./import-equals")?.importType, "require");
  assert.equal(bySpecifier.get("./re-export")?.importType, "re-export");
  assert.equal(bySpecifier.get("./type-only")?.isTypeOnly, true);
});

test("extractor reports 1-based line numbers", () => {
  const result = extractFileDependencies("src/a.ts", 'const x = 1;\n\nimport { y } from "./b";\n');
  assert.equal(result.dependencies[0]?.line, 3);
});

test("extractor parses TSX and counts exports", () => {
  const result = extractFileDependencies(
    "src/App.tsx",
    `export default function App() { return <div className="x">Hi</div>; }\nexport const value = 1;\n`,
  );
  assert.equal(result.parseError, null);
  assert.equal(result.exportsCount, 2);
});

test("extractor returns a parse error instead of throwing", () => {
  const result = extractFileDependencies("src/broken.ts", "const = ;");
  assert.ok(result.parseError && result.parseError.length > 0);
  assert.deepEqual(result.dependencies, []);
});

test("only JavaScript/TypeScript source extensions are graph sources", () => {
  for (const path of ["a.ts", "a.tsx", "a.js", "a.jsx", "a.mjs", "a.cjs", "a.mts", "a.cts"]) {
    assert.equal(isGraphSourcePath(path), true, path);
  }
  for (const path of ["a.json", "a.css", "a.py", "a.d.ts", "a.ts.map", "a"]) {
    assert.equal(isGraphSourcePath(path), false, path);
  }
});

// ---------------------------------------------------------------------------
// Resolution
// ---------------------------------------------------------------------------

test("relative imports resolve with extensions, index files and barrels", () => {
  const index = buildFileIndex([
    "src/a.ts",
    "src/b.tsx",
    "src/utils/index.ts",
    "src/feature/page.ts",
  ]);
  assert.equal(resolveDependency("./b", "src/a.ts", index, DEFAULT_RESOLUTION_CONFIG), "src/b.tsx");
  assert.equal(resolveDependency("./utils", "src/a.ts", index, DEFAULT_RESOLUTION_CONFIG), "src/utils/index.ts");
  assert.equal(
    resolveDependency("./feature/page.ts", "src/a.ts", index, DEFAULT_RESOLUTION_CONFIG),
    "src/feature/page.ts",
  );
  assert.equal(
    resolveDependency("../feature/page", "src/utils/index.ts", index, DEFAULT_RESOLUTION_CONFIG),
    "src/feature/page.ts",
  );
});

test("baseUrl and tsconfig path aliases resolve", () => {
  const index = buildFileIndex(["src/lib/format.ts", "src/app/page.tsx", "src/shared/ui/button.tsx"]);
  const aliasConfig = parseModuleResolutionConfig(
    JSON.stringify({
      compilerOptions: {
        baseUrl: ".",
        paths: {
          "@/*": ["./src/*"],
          "@ui/*": ["./src/shared/ui/*"],
        },
      },
    }),
  );
  assert.equal(
    resolveDependency("@/lib/format", "src/app/page.tsx", index, aliasConfig),
    "src/lib/format.ts",
  );
  assert.equal(
    resolveDependency("@ui/button", "src/app/page.tsx", index, aliasConfig),
    "src/shared/ui/button.tsx",
  );

  const baseUrlConfig = parseModuleResolutionConfig(
    JSON.stringify({ compilerOptions: { baseUrl: "src" } }),
  );
  assert.equal(
    resolveDependency("lib/format", "src/app/page.tsx", index, baseUrlConfig),
    "src/lib/format.ts",
  );
});

test("tsconfig JSONC comments and trailing commas are tolerated", () => {
  const config = parseModuleResolutionConfig(`{
    // project aliases
    "compilerOptions": {
      "baseUrl": ".",
      "paths": {
        "@/*": ["./src/*"], /* trailing comma below */
      },
    },
  }`);
  const index = buildFileIndex(["src/lib/a.ts"]);
  assert.equal(resolveDependency("@/lib/a", "src/app.ts", index, config), "src/lib/a.ts");
});

test("resolution is case-insensitive only when unambiguous", () => {
  const index = buildFileIndex(["src/Button.tsx"]);
  assert.equal(resolveDependency("./button", "src/app.tsx", index, DEFAULT_RESOLUTION_CONFIG), "src/Button.tsx");

  const ambiguous = buildFileIndex(["src/Button.tsx", "src/BUTTON.tsx"]);
  assert.equal(resolveDependency("./button", "src/app.tsx", ambiguous, DEFAULT_RESOLUTION_CONFIG), null);
});

test("external packages, URLs and root escapes never resolve", () => {
  const index = buildFileIndex(["src/a.ts", "src/b.ts"]);
  for (const specifier of [
    "react",
    "lodash/fp",
    "node:fs",
    "https://esm.sh/react",
    "/etc/passwd",
    "../../../../etc/passwd",
    "..\\..\\outside",
    "",
  ]) {
    assert.equal(resolveDependency(specifier, "src/a.ts", index, DEFAULT_RESOLUTION_CONFIG), null, specifier);
  }
});

test("internal-looking specifiers are distinguishable from packages", () => {
  assert.equal(looksLikeInternalSpecifier("./missing", DEFAULT_RESOLUTION_CONFIG), true);
  assert.equal(looksLikeInternalSpecifier("react", DEFAULT_RESOLUTION_CONFIG), false);
  const config = parseModuleResolutionConfig(
    JSON.stringify({ compilerOptions: { paths: { "@/*": ["./src/*"] } } }),
  );
  assert.equal(looksLikeInternalSpecifier("@/missing", config), true);
});

// ---------------------------------------------------------------------------
// Exclusions and heuristics
// ---------------------------------------------------------------------------

test("dependency/build folders and generated files are excluded", () => {
  for (const path of [
    "node_modules/react/index.js",
    "app/node_modules/pkg/a.ts",
    "dist/bundle.js",
    "build/app.js",
    ".next/server/page.js",
    "coverage/report.js",
    "src/generated/client.ts",
    "src/__generated__/api.ts",
    "vendor/lib/a.js",
    "src/x.min.js",
    "src/types.d.ts",
  ]) {
    assert.equal(isExcludedGraphPath(path), true, path);
  }
  assert.equal(isExcludedGraphPath("src/components/button.tsx"), false);
});

test("test files are detected without misclassifying names", () => {
  for (const path of [
    "src/a.test.ts",
    "src/a.spec.tsx",
    "test/helpers.ts",
    "tests/unit/a.ts",
    "__tests__/a.tsx",
    "src/__mocks__/api.ts",
    "src/button-test.ts",
  ]) {
    assert.equal(isTestFilePath(path), true, path);
  }
  for (const path of ["src/testimony.ts", "src/contest.ts", "src/latest.ts"]) {
    assert.equal(isTestFilePath(path), false, path);
  }
});

test("entry point heuristic prefers conventional names and root files", () => {
  assert.equal(isLikelyEntryPointPath("src/main.ts"), true);
  assert.equal(isLikelyEntryPointPath("app/page.tsx"), true);
  assert.equal(isLikelyEntryPointPath("server.ts"), true);
  assert.equal(isLikelyEntryPointPath("src/helper.ts"), false);
});

// ---------------------------------------------------------------------------
// Graph building
// ---------------------------------------------------------------------------

test("duplicate imports between one pair become a single edge", () => {
  const graph = build([
    file(
      "src/a.ts",
      `import { x } from "./b";\nimport "./b";\nexport { y } from "./b";\nconst lazy = import("./b");\n`,
    ),
    file("src/b.ts", "export const x = 1;\nexport const y = 2;\n"),
  ]);

  assert.equal(graph.edges.length, 1);
  const edge = graph.edges[0];
  assert.ok(edge);
  assert.equal(edge.id, "src/a.ts->src/b.ts");
  assert.equal(edge.imports.length, 4);
  assert.deepEqual(
    edge.imports.map((entry) => entry.importType),
    ["static", "static", "re-export", "dynamic"],
  );
  assert.equal(edge.isTypeOnly, false);
  assert.equal(graph.nodes.find((node) => node.path === "src/a.ts")?.outgoingCount, 1);
  assert.equal(graph.nodes.find((node) => node.path === "src/b.ts")?.importCount, 1);
});

test("an edge with only type imports is marked type-only", () => {
  const graph = build([
    file("src/a.ts", 'import type { T } from "./b";\n'),
    file("src/b.ts", "export interface T { value: string }\n"),
  ]);
  assert.equal(graph.edges.length, 1);
  assert.equal(graph.edges[0]?.isTypeOnly, true);
  assert.equal(graph.stats.typeOnlyDependencies, 1);
});

test("two-file and self cycles are reported", () => {
  const graph = build([
    file("src/a.ts", 'import { b } from "./b";\n'),
    file("src/b.ts", 'import { a } from "./a";\n'),
    file("src/self.ts", 'import { self } from "./self";\n'),
  ]);

  assert.equal(graph.stats.cycleCount, 2);
  assert.deepEqual(graph.stats.circularDependencies, [
    ["src/a.ts", "src/b.ts"],
    ["src/self.ts"],
  ]);
});

test("entry points and potential orphans are labelled honestly", () => {
  const graph = build([
    file("src/main.ts", 'import { a } from "./a";\n'),
    file("src/a.ts", "export const a = 1;\n"),
    file("src/orphan.ts", "export const orphan = 1;\n"),
  ]);

  const byPath = new Map(graph.nodes.map((node) => [node.path, node]));
  assert.equal(byPath.get("src/main.ts")?.isLikelyEntryPoint, true);
  assert.equal(byPath.get("src/main.ts")?.isPotentialOrphan, false);
  assert.equal(byPath.get("src/orphan.ts")?.isPotentialOrphan, true);
  assert.equal(byPath.get("src/a.ts")?.importCount, 1);
  assert.equal(graph.stats.entryPoints, 1);
  assert.equal(graph.stats.potentialOrphans, 1);
});

test("excluding tests removes their nodes and edges", () => {
  const files = [
    file("src/a.ts", 'import { helper } from "./helper";\n'),
    file("src/helper.ts", "export const helper = 1;\n"),
    file("src/a.test.ts", 'import { a } from "./a";\n'),
  ];

  const withTests = build(files, true);
  assert.equal(withTests.nodes.length, 3);
  assert.equal(withTests.edges.length, 2);

  const withoutTests = build(files, false);
  assert.equal(withoutTests.nodes.length, 2);
  assert.equal(withoutTests.edges.length, 1);
  assert.deepEqual(
    withoutTests.nodes.map((node) => node.path),
    ["src/a.ts", "src/helper.ts"],
  );
});

test("stats summarise folders, most imported and highest outgoing", () => {
  const graph = build([
    file("src/app/main.ts", 'import { b } from "../lib/b";\nimport { c } from "../lib/c";\n'),
    file("src/lib/b.ts", 'import { c } from "./c";\n'),
    file("src/lib/c.ts", "export const c = 1;\n"),
  ]);

  assert.equal(graph.stats.files, 3);
  assert.equal(graph.stats.dependencies, 3);
  assert.equal(graph.stats.folders, 2);
  assert.deepEqual(graph.stats.mostImported[0], { path: "src/lib/c.ts", incoming: 2 });
  assert.deepEqual(graph.stats.highestOutgoing[0], { path: "src/app/main.ts", outgoing: 2 });
});

test("files without content still appear as nodes and are counted", () => {
  const graph = build([file("src/main.ts", 'import "./a";\n'), file("src/a.ts", null)]);

  const node = graph.nodes.find((entry) => entry.path === "src/a.ts");
  assert.ok(node);
  assert.equal(node.contentAvailable, false);
  assert.equal(graph.stats.filesWithoutContent, 1);
  // The importing file's text is known, so the edge is real; only a.ts's own
  // imports are unknowable.
  assert.equal(graph.edges.length, 1);
  assert.equal(graph.edges[0]?.target, "src/a.ts");
});

test("a malformed file is reported but does not break the graph", () => {
  const graph = build([
    file("src/main.ts", 'import { a } from "./a";\n'),
    file("src/a.ts", "const = ;"),
  ]);

  assert.equal(graph.stats.files, 2);
  assert.equal(graph.stats.parseFailures.length, 1);
  assert.equal(graph.stats.parseFailures[0]?.path, "src/a.ts");
  assert.equal(graph.nodes.find((node) => node.path === "src/a.ts")?.parseError !== null, true);
  assert.equal(graph.edges.length, 1);
});

test("unresolved relative imports are reported, packages are not", () => {
  const graph = build([
    file("src/main.ts", 'import "./missing";\nimport { useState } from "react";\n'),
  ]);

  assert.equal(graph.stats.unresolvedInternalImports.length, 1);
  assert.equal(graph.stats.unresolvedInternalImports[0]?.specifier, "./missing");
});

test("excluded folders are never nodes even when present in metadata", () => {
  const graph = build([
    file("node_modules/pkg/index.js", 'import "./dep";\n'),
    file("dist/bundle.js", "export const bundle = 1;\n"),
    file("src/main.ts", "export const main = 1;\n"),
  ]);

  assert.deepEqual(
    graph.nodes.map((node) => node.path),
    ["src/main.ts"],
  );
});

// ---------------------------------------------------------------------------
// Cache key
// ---------------------------------------------------------------------------

test("graph cache key is deterministic and version aware", () => {
  const base = {
    repositoryVersion: "commit-a",
    analysisId: "analysis-1",
    parserVersion: "1.0.0",
    schemaVersion: "1",
    options: { includeTests: true },
  };

  const key = buildGraphCacheKey(base);
  assert.equal(key, buildGraphCacheKey({ ...base }));
  assert.match(key, /^[a-f0-9]{64}$/);
  assert.ok(key.length <= 200);

  assert.notEqual(key, buildGraphCacheKey({ ...base, repositoryVersion: "commit-b" }));
  assert.notEqual(key, buildGraphCacheKey({ ...base, analysisId: "analysis-2" }));
  assert.notEqual(key, buildGraphCacheKey({ ...base, parserVersion: "2.0.0" }));
  assert.notEqual(key, buildGraphCacheKey({ ...base, schemaVersion: "2" }));
  assert.notEqual(key, buildGraphCacheKey({ ...base, options: { includeTests: false } }));
});

test("repository version prefers the commit and falls back to the analysis", () => {
  assert.equal(computeRepositoryVersion("abc123", "analysis-1"), "abc123");
  assert.equal(computeRepositoryVersion(null, "analysis-1"), "analysis-1");
  assert.equal(computeRepositoryVersion("   ", "analysis-1"), "analysis-1");
});
