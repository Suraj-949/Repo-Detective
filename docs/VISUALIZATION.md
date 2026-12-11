# Repo Detective --- Interactive Code Visualization

> Technical documentation of the Visualize implementation in `main`: how
> repository source becomes an interactive file-dependency graph.

Repository: https://github.com/Suraj-949/Repo-Detective

## 1. Purpose and scope

Visualize builds a **static, file-level dependency graph** for supported
JavaScript/TypeScript files in an analyzed repository.

-   **Node:** one included source file.
-   **Directed edge:** a detected dependency from the importing file to
    the imported file.
-   **Edge metadata:** original module specifier, source line, import
    form, symbols, and type-only flag.
-   **Graph statistics:** likely entry points, potential orphans,
    cycles, highly imported files, parse failures, and unresolved
    imports.

This is not a function-call graph or runtime trace. The repository is
not executed. It does not prove that a function runs or that a file is
unused. The current extractor focuses on JS/TS and does not model Python
or Java imports.

## 2. Libraries and installations

  ------------------------------------------------------------------------
  Package                        Version in manifest Purpose
  --------------------- ---------------------------- ---------------------
  `@babel/parser`                         `^7.29.18` Parse source into an
                                                     AST and extract
                                                     import/export syntax.

  `@xyflow/react`                          `^13.0.3` Interactive graph
                                                     canvas: nodes, edges,
                                                     selection, drag,
                                                     zoom, pan.

  `elkjs`                                  `^0.12.2` Calculate graph
                                                     positions and edge
                                                     routing.

  `dagre`                                   `^0.8.5` Installed dependency,
                                                     but not the active
                                                     layout engine in
                                                     inspected
                                                     `graph-layout.ts`.

  `lucide-react`                           `^1.89.0` UI icons.

  Prisma + PostgreSQL       `@prisma/client ^7.10.1` Persist repository
                                                     analysis and graph
                                                     cache.

  Node built-ins                                 --- `node:path` for
                                                     paths; `node:crypto`
                                                     for SHA-256.
  ------------------------------------------------------------------------

React Flow and ELK.js are not interchangeable: React Flow renders and
manages interactions; ELK.js computes layout. Dagre is present in
`package.json`, but the inspected layout file uses ELK.

Install declared dependencies:

``` bash
# Frontend
cd my-app
npm install

# Backend
cd ../server
npm install
```

## 3. End-to-end architecture

``` text
Selected repository + completed analysis
                 |
                 v
          Graph service
   - authorization / repository lookup
   - load analyzed file list
   - hydrate missing source from GitHub
                 |
                 v
      Dependency extractor
   - Babel parses JS/TS into AST
   - inspect import/export/require syntax
   - emit dependency records
                 |
                 v
       Dependency resolver
   - resolve relative module paths
   - try extensions and directory index files
   - read tsconfig/jsconfig aliases
   - match against real repository file index
                 |
                 v
           Graph builder
   - create nodes and directed edges
   - aggregate repeated imports
   - calculate statistics
   - detect strongly connected components
                 |
                 v
          Graph cache
   - versioned SHA-256 key
   - reuse a valid graph
                 |
                 v
           Graph API response
                 |
                 v
        Frontend Visualize page
   - React Query requests graph
   - ELK.js calculates layout
   - React Flow renders interactive canvas
```

A valid cache hit can avoid repeating hydration, parsing, resolution,
and graph construction.

## 4. Dependency extraction: Babel and AST

Main file:
[`dependency-extractor.service.ts`](https://github.com/Suraj-949/Repo-Detective/blob/main/server/src/services/graph/dependency-extractor.service.ts)

An **Abstract Syntax Tree (AST)** is a structured representation of
source-code syntax. Babel parses code and creates syntax nodes. The
extractor walks those nodes rather than searching raw text with regular
expressions.

For example:

``` ts
import Button from "./components/Button";
export { formatDate } from "../utils/date";
const settings = import("./pages/Settings");
const fs = require("node:fs");
```

The extractor recognizes: - static `ImportDeclaration`; - re-export
declarations; - literal dynamic `import()` expressions; - literal
CommonJS `require()` calls; - TypeScript import-equals declarations; -
export declarations and selected CommonJS export assignments.

Each dependency record can contain: - `specifier` --- module path from
source; - `importType` --- `static`, `dynamic`, `require`, or
`re-export`; - `symbols` --- imported/exported symbols or markers; -
`isTypeOnly` --- whether it is type-only; - `line` --- 1-based source
line.

Supported source extensions:

``` text
.ts .tsx .mts .cts
.js .jsx .mjs .cjs
```

Declaration files such as `*.d.ts` are excluded from ordinary
graph-source parsing.

### Why AST instead of regex?

Regex operates on raw text and can match import-like text inside
comments or strings. AST parsing understands syntax structure and source
locations. It is more reliable for syntax extraction, but it is still
static analysis---not execution.

A literal dynamic import like `import("./settings")` can be extracted. A
computed expression like `import("./modules/" + moduleName)` does not
identify one exact target statically and should not be assumed
resolvable.

Parse errors are recorded for the affected file; one malformed file
should not crash the whole graph build.

## 5. Dependency resolution

Main file:
[`dependency-resolver.service.ts`](https://github.com/Suraj-949/Repo-Detective/blob/main/server/src/services/graph/dependency-resolver.service.ts)

Extraction discovers a specifier such as `./Button` or
`@/components/Button`. Resolution maps it to an actual file in the
analyzed repository.

### Repository file index

The resolver builds an index of analyzed repository paths. It only
returns paths present in this index. Therefore external packages such as
`react` do not become fake internal source-file nodes.

### Resolution strategies

1.  Relative paths: `./utils`, `../components`.
2.  Extension candidates: try supported JS/TS extensions when omitted.
3.  Directory index candidates: `folder/index.ts`, `folder/index.tsx`,
    etc.
4.  JS-to-TS fallback: emitted `.js` paths may map to `.ts`/`.tsx`
    source candidates where supported.
5.  `tsconfig.json` / `jsconfig.json`: read `compilerOptions.baseUrl`
    and `compilerOptions.paths`.
6.  Case-insensitive fallback only when the match is unambiguous.

The resolver normalizes repository-relative paths and rejects unsafe
paths that could escape the repository root. JSONC comments and trailing
commas are handled when reading config. Invalid config falls back to
default resolution.

Example alias:

``` jsonc
{
  "compilerOptions": {
    "baseUrl": ".",
    "paths": { "@/*": ["src/*"] }
  }
}
```

`@/components/Header` can resolve to `src/components/Header.tsx` if that
file exists in the repository index.

If no unique indexed file matches, the import remains unresolved. The
graph does not invent a target.

## 6. Graph construction

Main file:
[`graph-builder.service.ts`](https://github.com/Suraj-949/Repo-Detective/blob/main/server/src/services/graph/graph-builder.service.ts)

If `App.tsx` imports `Header.tsx`, edge direction is **importer →
imported file**:

``` text
App.tsx  ─────imports─────>  Header.tsx
```

Multiple import statements between the same source and target can be
aggregated into one file-to-file edge. The edge retains individual
import metadata: specifier, line, import type, symbols, and type-only
status.

Graph response types are defined in
[`graph.types.ts`](https://github.com/Suraj-949/Repo-Detective/blob/main/server/src/services/graph/graph.types.ts).
The response includes nodes, edges, statistics, circular dependency
groups, parse failures, unresolved imports, and repository/analysis
version metadata.

## 7. Circular dependency detection: Tarjan SCC

The graph builder uses an **iterative Tarjan strongly connected
components (SCC)** algorithm.

Example cycle:

``` text
A.ts → B.ts → C.ts
 ^             |
 |_____________|
```

High-level steps: 1. Visit nodes and assign discovery indices and
low-link values. 2. Track the active traversal path with a stack. 3. Use
low-link values to identify strongly connected components. 4. A
component with multiple nodes is cyclic; a one-node component is cyclic
only if it has a self-loop.

Time complexity: **O(V + E)**, where `V` is node count and `E` is edge
count.

A cycle is a structural warning, not proof that the application is
broken. It can complicate module initialization, testing, and
maintenance.

## 8. Graph service and scale limits

Main file:
[`graph.service.ts`](https://github.com/Suraj-949/Repo-Detective/blob/main/server/src/services/graph/graph.service.ts)

The graph service coordinates authorization, analysis selection, file
loading, GitHub content hydration, cache lookup, graph generation, and
response construction.

Inspected limits:

  Setting                              Value
  -------------------------------- ---------
  Maximum graph files                    800
  Maximum source-content fetches         300
  Content fetch concurrency                6
  Graph cache retention              14 days

These bounds control GitHub/API traffic, memory, parsing time, and
browser rendering cost. Very large repositories may be represented
partially.

Failure/incomplete-data behavior: - A node can exist even if source
content could not be loaded; outgoing dependencies may be unknown. -
Parse failures are recorded instead of failing the entire graph. -
Unresolved imports are reported instead of linked to guessed targets. -
Files beyond the graph limit are skipped and reflected in truncation
metadata.

## 9. Graph caching

Main file:
[`graph-cache.service.ts`](https://github.com/Suraj-949/Repo-Detective/blob/main/server/src/services/graph/graph-cache.service.ts)

The SHA-256 graph cache key incorporates: - graph schema version; -
parser version; - repository version (latest commit SHA when available,
otherwise analysis ID); - analysis ID; - graph options, including
`includeTests`.

A change to any relevant input changes the key. A matching key allows
the stored graph to be reused. This is a deterministic fingerprint, not
encryption.

## 10. Frontend rendering and layout

### React Flow

Main file:
[`graph-canvas.tsx`](https://github.com/Suraj-949/Repo-Detective/blob/main/my-app/src/components/visualize/graph-canvas.tsx)

`@xyflow/react` renders nodes and edges and manages node selection,
dragging, zooming, panning, viewport controls, and minimap integration.
Custom node/edge UI is in
[`graph-elements.tsx`](https://github.com/Suraj-949/Repo-Detective/blob/main/my-app/src/components/visualize/graph-elements.tsx).

### ELK.js

Main file:
[`graph-layout.ts`](https://github.com/Suraj-949/Repo-Detective/blob/main/my-app/src/lib/explore/graph-layout.ts)

ELK is imported lazily. The inspected layout uses: - layered
algorithm; - `RIGHT` or `DOWN` direction; - configured node/layer
spacing; - `NETWORK_SIMPLEX` node placement; - `LAYER_SWEEP` crossing
minimization; - spline edge routing; - separate connected components.

ELK calculates coordinates and layout dimensions; React Flow renders the
graph using those coordinates.

## 11. Visualize UI and interactions

Main files: -
[`visualize-view.tsx`](https://github.com/Suraj-949/Repo-Detective/blob/main/my-app/src/components/visualize/visualize-view.tsx) -
[`graph-workspace.tsx`](https://github.com/Suraj-949/Repo-Detective/blob/main/my-app/src/components/visualize/graph-workspace.tsx) -
[`graph-sidebar.tsx`](https://github.com/Suraj-949/Repo-Detective/blob/main/my-app/src/components/visualize/graph-sidebar.tsx) -
[`file-details-panel.tsx`](https://github.com/Suraj-949/Repo-Detective/blob/main/my-app/src/components/visualize/file-details-panel.tsx)

The page loads the selected repository graph and wraps the workspace in
`ReactFlowProvider`. The inspected view requests `includeTests = true`
by default.

Workspace features: - file search and graph filters; - entry-point and
potential-orphan filters; - hide-tests filtering; - circular-dependency
filter; - dependency-depth controls; - folder focus; - Auto Layout,
Reset Layout, Fit to Screen, Full Screen, Refresh; - selected-file
details and incoming/outgoing dependency lists.

The details panel shows language, size, import/export counts, parse
errors, cycle members, importers, and outgoing dependencies. Users can
focus a node, copy its path, or open it in Code Explorer.

**Hide Tests clarification:** test files are included in the graph
request by default. Hiding them is a frontend filter, not proof that the
backend did not analyze them.

## 12. Interpretation caveats

  -----------------------------------------------------------------------
  UI concept                          Correct interpretation
  ----------------------------------- -----------------------------------
  Dependency graph                    Static file-level import/export
                                      relationships.

  Not a call graph                    Does not show every function
                                      calling another function.

  Not runtime tracing                 Does not execute the app or observe
                                      runtime paths.

  Potential orphan                    No incoming edge detected; not
                                      proof the file is unused.

  Likely entry point                  Heuristic, not guaranteed
                                      framework/runtime entry point.

  Unresolved import                   Could not confidently map specifier
                                      to an indexed file.

  Source unavailable                  Node exists, but outgoing
                                      dependencies may be unknown.

  External package                    `react` etc. are not internal
                                      source-file nodes.
  -----------------------------------------------------------------------

## 13. Source files to study

  -------------------------------------------------------------------------------------------------
  File                                                          Focus
  ------------------------------------------------------------- -----------------------------------
  `server/src/services/graph/dependency-extractor.service.ts`   AST parsing and extraction.

  `server/src/services/graph/dependency-resolver.service.ts`    File index, paths, extensions,
                                                                aliases.

  `server/src/services/graph/graph-builder.service.ts`          Nodes, edges, statistics, Tarjan
                                                                SCC.

  `server/src/services/graph/graph.service.ts`                  Orchestration, hydration, limits.

  `server/src/services/graph/graph-cache.service.ts`            Cache fingerprint.

  `server/src/services/graph/graph.types.ts`                    Graph data contracts.

  `my-app/src/lib/explore/graph-layout.ts`                      ELK configuration.

  `my-app/src/components/visualize/graph-canvas.tsx`            React Flow integration.

  `my-app/src/components/visualize/graph-elements.tsx`          Custom nodes and edges.

  `my-app/src/components/visualize/graph-workspace.tsx`         Filters, controls, selection.

  `my-app/src/components/visualize/visualize-view.tsx`          Page loading and graph query.

  `my-app/src/lib/api/repositories.ts`                          Graph API request.

  `my-app/src/lib/api/types.ts`                                 Frontend graph types.
  -------------------------------------------------------------------------------------------------

## 14. Interview questions

**Why Babel Parser?** It parses source into an AST so actual
import/export syntax can be inspected without executing repository code.

**Extraction vs resolution?** Extraction discovers a specifier;
resolution maps it to an actual repository file using path rules and the
indexed files.

**Why a file index?** It verifies targets exist in the repository and
prevents external packages or guessed paths from becoming internal
nodes.

**What is edge direction?** Importer → imported file. If A imports B,
the edge is `A → B`.

**How are cycles detected?** Tarjan SCC, O(V + E).

**Why cache the graph?** Source hydration, parsing, resolution, and
graph building can be expensive. Versioned inputs allow safe reuse when
relevant inputs have not changed.

**React Flow vs ELK?** React Flow renders and handles interaction; ELK
computes positions and routing.

**Does it show function calls?** No. It shows static file-level
dependencies.

**What is a potential orphan?** A file with no detected incoming
dependency in the analyzed graph. It is a heuristic, not proof of unused
code.

## 15. End-to-end example

Repository:

``` text
src/
  App.tsx
  components/Header.tsx
  utils/date.ts
```

`App.tsx`:

``` ts
import Header from "./components/Header";
import { formatDate } from "./utils/date";
```

1.  Graph service loads analyzed files and source content.
2.  Babel parses `App.tsx`.
3.  Extractor emits the two module specifiers.
4.  Resolver maps them to real indexed files.
5.  Builder creates three nodes and edges `App.tsx → Header.tsx` and
    `App.tsx → date.ts`.
6.  Builder calculates statistics and checks cycles.
7.  Cache stores or reuses the versioned graph.
8.  Frontend asks ELK for layout and React Flow renders the graph.

## 16. Learning checklist

-   [ ] Explain AST parsing and why it is preferable to regex for syntax
    extraction.
-   [ ] Explain extraction vs resolution.
-   [ ] Explain relative paths, extensions, index files, and aliases.
-   [ ] Explain why only indexed files become internal nodes.
-   [ ] Explain importer → imported edge direction.
-   [ ] Explain Tarjan SCC and O(V + E).
-   [ ] Explain graph cache version inputs.
-   [ ] Distinguish React Flow from ELK.js.
-   [ ] Explain why this is not runtime tracing or a call graph.
-   [ ] Explain graph limits and orphan/entry-point heuristics.
