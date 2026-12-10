import type { FrameworkInfo, RepositoryTreeNode } from "@/lib/api/types";

export type FolderCategory =
  | "frontend"
  | "backend"
  | "routes"
  | "controllers"
  | "services"
  | "database"
  | "middleware"
  | "components"
  | "hooks"
  | "utilities"
  | "tests"
  | "configuration"
  | "assets"
  | "documentation"
  | "other";

export interface ExploreFile {
  path: string;
  name: string;
  extension: string | null;
  language: string | null;
  size: number | null;
  isBinary: boolean;
}

export interface FolderLanguageStat {
  language: string;
  files: number;
  bytes: number;
}

export interface FolderExtensionStat {
  extension: string;
  files: number;
}

export interface ExploreFolder {
  path: string;
  name: string;
  depth: number;
  files: ExploreFile[];
  directFiles: ExploreFile[];
  subfolders: string[];
  languageStats: FolderLanguageStat[];
  extensionStats: FolderExtensionStat[];
  category: FolderCategory;
  score: number;
  reasons: string[];
}

export interface RepositoryIndex {
  root: RepositoryTreeNode;
  files: ExploreFile[];
  folders: ExploreFolder[];
  filesByPath: Map<string, ExploreFile>;
  folderByPath: Map<string, ExploreFolder>;
}

export interface EntryPoint {
  path: string;
  name: string;
  reason: string;
}

export interface ConfigFile {
  path: string;
  name: string;
  reason: string;
}

export interface HealthSignal {
  label: string;
  status: "present" | "missing" | "unknown";
  detail: string;
}

export interface FileInsight {
  lineCount: number;
  imports: Array<{ source: string; line: number }>;
  exports: Array<{ name: string; kind: string; line: number }>;
  functions: Array<{ name: string; line: number }>;
  todos: Array<{ label: string; line: number; text: string }>;
  risks: string[];
}

export interface DetectedEndpoint {
  method: string;
  path: string;
  filePath: string;
  framework:
    | "next-app"
    | "next-pages"
    | "express"
    | "nest"
    | "fastapi"
    | "flask"
    | "spring"
    | "unknown";
  signals: string[];
  line: number | null;
}

export interface ChecklistItem {
  label: string;
  detail: string;
  evidence: string[];
}

const SKIPPED_FOLDER_NAMES = new Set([
  "node_modules",
  "vendor",
  "dist",
  "build",
  "out",
  "coverage",
  ".next",
  ".nuxt",
  ".turbo",
  ".git",
  "__pycache__",
  ".venv",
  "venv",
]);

const CATEGORY_BY_SEGMENT: Record<string, FolderCategory> = {
  frontend: "frontend",
  client: "frontend",
  web: "frontend",
  app: "frontend",
  pages: "frontend",
  views: "frontend",
  screens: "frontend",
  backend: "backend",
  server: "backend",
  api: "routes",
  routes: "routes",
  route: "routes",
  routers: "routes",
  router: "routes",
  controllers: "controllers",
  controller: "controllers",
  services: "services",
  service: "services",
  models: "database",
  model: "database",
  entities: "database",
  entity: "database",
  schema: "database",
  schemas: "database",
  prisma: "database",
  migrations: "database",
  migration: "database",
  db: "database",
  database: "database",
  middleware: "middleware",
  middlewares: "middleware",
  guards: "middleware",
  guard: "middleware",
  interceptors: "middleware",
  components: "components",
  component: "components",
  ui: "components",
  hooks: "hooks",
  hook: "hooks",
  utils: "utilities",
  util: "utilities",
  helpers: "utilities",
  helper: "utilities",
  common: "utilities",
  shared: "utilities",
  lib: "utilities",
  libs: "utilities",
  tests: "tests",
  test: "tests",
  __tests__: "tests",
  spec: "tests",
  specs: "tests",
  e2e: "tests",
  cypress: "tests",
  playwright: "tests",
  config: "configuration",
  configs: "configuration",
  configuration: "configuration",
  scripts: "configuration",
  tooling: "configuration",
  infra: "configuration",
  infrastructure: "configuration",
  terraform: "configuration",
  k8s: "configuration",
  kubernetes: "configuration",
  deploy: "configuration",
  deployment: "configuration",
  docker: "configuration",
  ".github": "configuration",
  docs: "documentation",
  doc: "documentation",
  documentation: "documentation",
  assets: "assets",
  static: "assets",
  public: "assets",
  images: "assets",
  img: "assets",
  fonts: "assets",
  media: "assets",
};

const CATEGORY_WEIGHTS: Record<string, number> = {
  src: 12,
  server: 12,
  backend: 10,
  app: 10,
  api: 10,
  routes: 9,
  controllers: 9,
  services: 9,
  prisma: 8,
  database: 8,
  db: 8,
  components: 8,
  middleware: 7,
  hooks: 6,
  lib: 6,
  utils: 5,
  config: 4,
  scripts: 3,
  tests: 3,
  docs: 2,
  public: 2,
  assets: 2,
};

const TEST_PATH_PATTERN =
  /(^|\/)(__tests__|tests?|specs?|e2e|cypress|playwright)(\/|$)|\.(test|spec)\.[a-z0-9]+$/i;

const SOURCE_EXTENSIONS = new Set([
  "ts",
  "tsx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "mts",
  "cts",
  "py",
  "go",
  "rs",
  "java",
  "kt",
  "kts",
  "cs",
  "rb",
  "php",
  "swift",
  "scala",
  "vue",
  "svelte",
  "astro",
]);

const SOURCE_FILE_PATTERN =
  /\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|kts|cs|rb|php|swift|scala|vue|svelte|astro)$/i;

function toExploreFile(node: RepositoryTreeNode): ExploreFile {
  return {
    path: node.path,
    name: node.name,
    extension: node.extension ?? null,
    language: node.language ?? null,
    size: node.size ?? null,
    isBinary: Boolean(node.isBinary),
  };
}

function inferFolderCategory(path: string, files: ExploreFile[]): FolderCategory {
  const segments = path.toLowerCase().split("/").filter(Boolean);

  for (let index = segments.length - 1; index >= 0; index -= 1) {
    const category = CATEGORY_BY_SEGMENT[segments[index]];
    if (category) {
      return category;
    }
  }

  const extensions = new Set(files.map((file) => file.extension?.toLowerCase() ?? ""));

  if (["tsx", "jsx", "vue", "svelte", "css", "scss"].some((ext) => extensions.has(ext))) {
    return "components";
  }
  if (extensions.has("prisma") || extensions.has("sql")) {
    return "database";
  }
  if (extensions.has("md") || extensions.has("mdx")) {
    return "documentation";
  }

  return "other";
}

function languageStatsFor(files: ExploreFile[]): FolderLanguageStat[] {
  const stats = new Map<string, FolderLanguageStat>();

  for (const file of files) {
    const language = file.language ?? file.extension?.toUpperCase() ?? "Other";
    const current = stats.get(language) ?? { language, files: 0, bytes: 0 };
    current.files += 1;
    current.bytes += file.size ?? 0;
    stats.set(language, current);
  }

  return Array.from(stats.values()).sort(
    (left, right) => right.files - left.files || right.bytes - left.bytes,
  );
}

function extensionStatsFor(files: ExploreFile[]): FolderExtensionStat[] {
  const stats = new Map<string, FolderExtensionStat>();

  for (const file of files) {
    const extension = file.extension?.toLowerCase() || "(none)";
    const current = stats.get(extension) ?? { extension, files: 0 };
    current.files += 1;
    stats.set(extension, current);
  }

  return Array.from(stats.values()).sort((left, right) => right.files - left.files);
}

export function buildRepositoryIndex(root: RepositoryTreeNode): RepositoryIndex {
  const rawFolders: Array<{ path: string; name: string; depth: number }> = [];
  const files: ExploreFile[] = [];

  function walk(node: RepositoryTreeNode, depth: number) {
    if (node.type === "DIRECTORY") {
      rawFolders.push({
        path: node.path,
        name: node.name || root.name || "Repository root",
        depth,
      });

      for (const child of node.children ?? []) {
        walk(child, depth + 1);
      }
      return;
    }

    files.push(toExploreFile(node));
  }

  walk(root, 0);
  files.sort((left, right) => left.path.localeCompare(right.path));

  const descendantFiles = new Map<string, ExploreFile[]>(
    rawFolders.map((folder) => [folder.path, []]),
  );
  const directFiles = new Map<string, ExploreFile[]>(
    rawFolders.map((folder) => [folder.path, []]),
  );

  for (const file of files) {
    const segments = file.path.split("/");
    const directory = segments.slice(0, -1).join("/");
    directFiles.get(directory)?.push(file);

    for (let index = 0; index < segments.length; index += 1) {
      const ancestor = segments.slice(0, index).join("/");
      descendantFiles.get(ancestor)?.push(file);
    }
  }

  const folders: ExploreFolder[] = rawFolders
    .filter((folder) => !SKIPPED_FOLDER_NAMES.has(folder.name.toLowerCase()))
    .map((folder) => {
      const folderFiles = descendantFiles.get(folder.path) ?? [];
      const category = inferFolderCategory(folder.path, folderFiles);
      const segmentWeight = Math.max(
        0,
        ...folder.path
          .toLowerCase()
          .split("/")
          .filter(Boolean)
          .map((segment) => CATEGORY_WEIGHTS[segment] ?? 0),
      );
      const score =
        folderFiles.length + segmentWeight * 4 + (folder.depth <= 2 ? 5 : 0);
      const folderLanguageStats = languageStatsFor(folderFiles);

      const reasons = [
        `${folderFiles.length} ${folderFiles.length === 1 ? "file" : "files"}`,
        `${folderLanguageStats.length} ${
          folderLanguageStats.length === 1 ? "language" : "languages"
        }`,
        `${category.replace("-", " ")} category`,
      ];

      if (folder.depth <= 2) {
        reasons.push("near the repository root");
      }

      return {
        path: folder.path,
        name: folder.name,
        depth: folder.depth,
        files: folderFiles,
        directFiles: directFiles.get(folder.path) ?? [],
        subfolders: rawFolders
          .filter(
            (candidate) =>
              candidate.path !== folder.path &&
              (folder.path === ""
                ? !candidate.path.includes("/")
                : candidate.path.startsWith(`${folder.path}/`) &&
                  !candidate.path.slice(folder.path.length + 1).includes("/")),
          )
          .map((candidate) => candidate.path),
        languageStats: languageStatsFor(folderFiles),
        extensionStats: extensionStatsFor(folderFiles),
        category,
        score,
        reasons,
      };
    })
    .sort((left, right) => left.path.localeCompare(right.path));

  const folderByPath = new Map(folders.map((folder) => [folder.path, folder]));
  const filesByPath = new Map(files.map((file) => [file.path, file]));

  return { root, files, folders, filesByPath, folderByPath };
}

export function getImportantFolders(index: RepositoryIndex, limit = 8): ExploreFolder[] {
  return index.folders
    .filter(
      (folder) =>
        folder.path !== "" &&
        folder.files.length > 0 &&
        folder.category !== "assets" &&
        folder.category !== "documentation",
    )
    .sort((left, right) => right.score - left.score || right.files.length - left.files.length)
    .slice(0, limit);
}

const ENTRY_POINT_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /^(?:src\/)?(?:index|main|app|server|bootstrap)\.[cm]?[jt]sx?$/i,
    reason: "Common root application entry filename.",
  },
  {
    pattern: /^(?:server|backend)\/src\/(?:index|main|server|app|bootstrap)\.[cm]?[jt]sx?$/i,
    reason: "Backend server entry filename.",
  },
  {
    pattern: /^(?:src\/)?app\/(?:layout|page)\.[jt]sx?$/i,
    reason: "Next.js App Router root file.",
  },
  {
    pattern: /^(?:src\/)?pages\/(?:_app|_document|index)\.[jt]sx?$/i,
    reason: "Next.js Pages Router root file.",
  },
  {
    pattern: /^(?:manage|app|main|wsgi|asgi)\.py$/i,
    reason: "Common Python application entry file.",
  },
  {
    pattern: /(^|\/)main\.go$/i,
    reason: "Go main package entry file.",
  },
  {
    pattern: /^(?:src\/)?main\.rs$/i,
    reason: "Rust binary entry file.",
  },
  {
    pattern: /^(?:src\/)?(?:Application|Program|Main)\.(?:java|kt|cs)$/i,
    reason: "Common JVM/.NET application entry file.",
  },
  {
    pattern: /^(?:src\/)?index\.(?:php|html)$/i,
    reason: "Common web application entry file.",
  },
];

export function findEntryPoints(index: RepositoryIndex, limit = 10): EntryPoint[] {
  const matches: EntryPoint[] = [];
  const seen = new Set<string>();

  for (const file of index.files) {
    for (const { pattern, reason } of ENTRY_POINT_PATTERNS) {
      if (pattern.test(file.path)) {
        if (!seen.has(file.path)) {
          seen.add(file.path);
          matches.push({ path: file.path, name: file.name, reason });
        }
        break;
      }
    }
  }

  return matches
    .sort((left, right) => left.path.split("/").length - right.path.split("/").length)
    .slice(0, limit);
}

const CONFIG_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /(^|\/)package\.json$/i, reason: "Node.js package manifest and scripts." },
  {
    pattern: /(^|\/)(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$/i,
    reason: "Dependency lockfile.",
  },
  {
    pattern: /(^|\/)(?:tsconfig|jsconfig)\.json$/i,
    reason: "TypeScript/JavaScript compiler configuration.",
  },
  {
    pattern:
      /(^|\/)(?:next|vite|webpack|rollup|esbuild|tailwind|postcss|eslint|prettier|jest|vitest|playwright|cypress)\.config\.[a-z0-9]+$/i,
    reason: "Build, linting, or testing configuration.",
  },
  { pattern: /(^|\/)Dockerfile$/i, reason: "Container image definition." },
  { pattern: /(^|\/)docker-compose\.ya?ml$/i, reason: "Local multi-service container setup." },
  { pattern: /(^|\/)\.env(?:\.example|\.sample|\.template)?$/i, reason: "Environment configuration." },
  {
    pattern: /(^|\/)\.github\/workflows\/.+\.ya?ml$/i,
    reason: "CI/CD workflow configuration.",
  },
  { pattern: /(^|\/)(?:prisma\/)?schema\.prisma$/i, reason: "Database schema and models." },
  {
    pattern:
      /(^|\/)(?:Makefile|Procfile|requirements\.txt|pyproject\.toml|Pipfile|go\.mod|Cargo\.toml|pom\.xml|build\.gradle(?:\.kts)?)$/i,
    reason: "Project build or dependency configuration.",
  },
];

export function findConfigFiles(index: RepositoryIndex, limit = 16): ConfigFile[] {
  const matches: ConfigFile[] = [];
  const seen = new Set<string>();

  for (const file of index.files) {
    for (const { pattern, reason } of CONFIG_PATTERNS) {
      if (pattern.test(file.path)) {
        if (!seen.has(file.path)) {
          seen.add(file.path);
          matches.push({ path: file.path, name: file.name, reason });
        }
        break;
      }
    }
  }

  return matches.slice(0, limit);
}

export function getHealthSignals(
  index: RepositoryIndex,
  frameworkInfo: FrameworkInfo | null,
): HealthSignal[] {
  const testFiles = index.files.filter((file) => TEST_PATH_PATTERN.test(file.path));
  const workflowFiles = index.files.filter((file) =>
    /(^|\/)\.github\/workflows\/.+\.ya?ml$/i.test(file.path),
  );
  const dockerFiles = index.files.filter((file) =>
    /(^|\/)(?:Dockerfile|docker-compose\.ya?ml)$/i.test(file.path),
  );
  const docsFiles = index.files.filter((file) =>
    /(^|\/)(?:README|CONTRIBUTING|CHANGELOG)(?:\.[a-z]+)?$/i.test(file.path),
  );
  const licenseFiles = index.files.filter((file) =>
    /(^|\/)(?:LICENSE|COPYING|NOTICE)(?:\.[a-z]+)?$/i.test(file.path),
  );
  const typeConfig = index.files.filter((file) => /(^|\/)tsconfig\.json$/i.test(file.path));

  return [
    {
      label: "Tests",
      status:
        frameworkInfo?.hasTests || testFiles.length > 0
          ? "present"
          : frameworkInfo
            ? "missing"
            : "unknown",
      detail:
        testFiles.length > 0
          ? `${testFiles.length} test-like file${testFiles.length === 1 ? "" : "s"} detected.`
          : "No test-like file paths were detected in the indexed tree.",
    },
    {
      label: "CI/CD",
      status: frameworkInfo?.hasCi || workflowFiles.length > 0 ? "present" : "missing",
      detail:
        workflowFiles.length > 0
          ? `${workflowFiles.length} GitHub workflow file${workflowFiles.length === 1 ? "" : "s"} detected.`
          : "No GitHub workflow configuration was found in the indexed tree.",
    },
    {
      label: "Containers",
      status:
        frameworkInfo?.hasDockerfile || dockerFiles.length > 0 ? "present" : "missing",
      detail:
        dockerFiles.length > 0
          ? `${dockerFiles.length} container definition${dockerFiles.length === 1 ? "" : "s"} detected.`
          : "No Dockerfile or docker-compose file was found.",
    },
    {
      label: "Documentation",
      status: docsFiles.length > 0 ? "present" : "missing",
      detail:
        docsFiles.length > 0
          ? `${docsFiles.length} top-level documentation file${docsFiles.length === 1 ? "" : "s"} detected.`
          : "No README or contribution documentation was found.",
    },
    {
      label: "License",
      status: licenseFiles.length > 0 ? "present" : "missing",
      detail:
        licenseFiles.length > 0
          ? "A license file was detected in the repository."
          : "No license file was detected in the indexed tree.",
    },
    {
      label: "Type checking",
      status: typeConfig.length > 0 ? "present" : "missing",
      detail:
        typeConfig.length > 0
          ? "A TypeScript configuration file was detected."
          : "No TypeScript configuration file was detected.",
    },
  ];
}

export function filterRepositoryTree(
  node: RepositoryTreeNode,
  matches: (node: RepositoryTreeNode) => boolean,
): RepositoryTreeNode | null {
  if (node.type === "FILE") {
    return matches(node) ? node : null;
  }

  if (node.path !== "" && matches(node)) {
    return node;
  }

  const children = (node.children ?? [])
    .map((child) => filterRepositoryTree(child, matches))
    .filter((child): child is RepositoryTreeNode => child !== null);

  if (children.length === 0) {
    return null;
  }

  return { ...node, children };
}

export function getLanguageDistribution(files: ExploreFile[]): FolderLanguageStat[] {
  return languageStatsFor(files);
}

export function getExtensionDistribution(files: ExploreFile[]): FolderExtensionStat[] {
  return extensionStatsFor(files);
}

export function isSourceFile(file: ExploreFile): boolean {
  return !file.isBinary && SOURCE_FILE_PATTERN.test(file.path);
}

export function isTestFile(path: string): boolean {
  return TEST_PATH_PATTERN.test(path);
}

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "how",
  "does",
  "do",
  "is",
  "are",
  "where",
  "should",
  "i",
  "we",
  "to",
  "for",
  "in",
  "of",
  "and",
  "or",
  "what",
  "which",
  "work",
  "works",
  "using",
  "use",
  "this",
  "that",
  "with",
  "from",
  "on",
  "it",
  "be",
  "can",
  "make",
  "change",
  "changes",
  "feature",
  "please",
  "explain",
  "find",
  "likely",
]);

const FEATURE_SYNONYMS: Record<string, string[]> = {
  auth: ["auth", "authentication", "login", "logout", "session", "jwt", "token", "user"],
  login: ["auth", "login", "session", "jwt", "token", "user"],
  registration: ["register", "registration", "signup", "sign", "auth", "user"],
  signup: ["register", "signup", "auth", "user"],
  repository: ["repo", "repository", "github", "import", "analysis"],
  import: ["import", "repository", "github", "analysis"],
  analysis: ["analysis", "analyses", "analyze", "repository", "tree", "detect"],
  ai: ["ai", "openrouter", "chat", "model", "prompt", "assistant"],
  chat: ["ai", "chat", "model", "message", "assistant"],
  database: ["db", "database", "prisma", "model", "schema", "migration"],
  api: ["api", "route", "router", "controller", "endpoint", "handler"],
  route: ["route", "router", "controller", "endpoint", "handler"],
  frontend: ["frontend", "client", "component", "page", "ui", "hook"],
  backend: ["backend", "server", "service", "controller", "route"],
  test: ["test", "spec", "jest", "vitest", "playwright", "cypress"],
  config: ["config", "env", "environment", "settings", "setup"],
};

export function tokenizeQuery(query: string): string[] {
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));

  const expanded = new Set(tokens);
  for (const token of tokens) {
    for (const synonym of FEATURE_SYNONYMS[token] ?? []) {
      expanded.add(synonym);
    }
  }

  return Array.from(expanded);
}

export function selectRelevantFiles(
  files: ExploreFile[],
  query: string,
  limit = 4,
): ExploreFile[] {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) {
    return [];
  }

  const scored = files
    .filter((file) => isSourceFile(file) && !isTestFile(file.path))
    .map((file) => {
      const path = file.path.toLowerCase();
      let score = 0;

      for (const token of tokens) {
        if (path.includes(token)) {
          score += token.length >= 5 ? 3 : 2;
        }
      }

      if (/(^|\/)(src|server|app|api|routes|controllers|services)\//.test(path)) {
        score += 1;
      }
      if (/\.(?:[cm]?[jt]sx?|py|go)$/.test(path)) {
        score += 1;
      }
      if (file.size !== null && file.size > 0 && file.size < 80_000) {
        score += 0.5;
      }

      return { file, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score || left.file.path.localeCompare(right.file.path));

  return scored.slice(0, limit).map((entry) => entry.file);
}

export function analyzeFileContent(path: string, content: string): FileInsight {
  const lines = content.split(/\r?\n/);
  const imports: Array<{ source: string; line: number }> = [];
  const exports: Array<{ name: string; kind: string; line: number }> = [];
  const functions: Array<{ name: string; line: number }> = [];
  const todos: Array<{ label: string; line: number; text: string }> = [];
  const seenImports = new Set<string>();
  const seenExports = new Set<string>();
  const seenFunctions = new Set<string>();

  const importPatterns = [
    /^\s*import\s+(?:type\s+)?(?:[^'"]*?\s+from\s+)?["']([^"']+)["']/,
    /^\s*(?:const|let|var)\s+[^=]+=\s*require\(\s*["']([^"']+)["']\s*\)/,
    /^\s*from\s+([A-Za-z0-9_.]+)\s+import\s+/,
    /^\s*import\s+([A-Za-z0-9_.]+)(?:\s+as\s+\w+)?\s*$/,
    /^\s*(?:from|import)\s+([A-Za-z0-9_.]+)/,
  ];

  const exportPatterns = [
    /^\s*export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|let|var|interface|type|enum)\s+([A-Za-z0-9_$]+)/,
    /^\s*export\s*\{([^}]+)\}/,
    /^\s*module\.exports\s*=/,
    /^\s*(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)/,
    /^\s*class\s+([A-Za-z_][A-Za-z0-9_]*)/,
    /^\s*func\s+([A-Z][A-Za-z0-9_]*)/,
    /^\s*type\s+([A-Z][A-Za-z0-9_]*)/,
  ];

  const functionPatterns = [
    /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)/,
    /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z0-9_$]+)\s*=>/,
    /^\s*(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)/,
    /^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_][A-Za-z0-9_]*)/,
  ];

  const isTypeScript = /\.[cm]?tsx?$/i.test(path);

  lines.forEach((line, index) => {
    const lineNumber = index + 1;

    for (const pattern of importPatterns) {
      const match = line.match(pattern);
      if (match) {
        const source = match[1];
        const key = `${source}:${lineNumber}`;
        if (!seenImports.has(key)) {
          seenImports.add(key);
          imports.push({ source, line: lineNumber });
        }
        break;
      }
    }

    for (const pattern of exportPatterns) {
      const match = line.match(pattern);
      if (match) {
        const names =
          match[1] && !match[1].includes("=>")
            ? match[1]
                .split(",")
                .map((item) => item.trim().split(/\s+as\s+/)[0])
                .filter(Boolean)
            : ["module.exports"];

        for (const name of names) {
          const key = `${name}:${lineNumber}`;
          if (!seenExports.has(key)) {
            seenExports.add(key);
            exports.push({ name, kind: "export", line: lineNumber });
          }
        }
        break;
      }
    }

    for (const pattern of functionPatterns) {
      const match = line.match(pattern);
      if (match) {
        const name = match[1];
        const key = `${name}:${lineNumber}`;
        if (!seenFunctions.has(key)) {
          seenFunctions.add(key);
          functions.push({ name, line: lineNumber });
        }
        break;
      }
    }

    const todoMatch = line.match(/\b(TODO|FIXME|HACK|XXX)\b[:\s-]*(.*)$/i);
    if (todoMatch) {
      todos.push({
        label: todoMatch[1].toUpperCase(),
        line: lineNumber,
        text: todoMatch[2].trim().slice(0, 240),
      });
    }
  });

  const risks: string[] = [];
  if (lines.length > 500) {
    risks.push(`Large file (${lines.length} lines). Review in sections before editing.`);
  }
  if (imports.length > 30) {
    risks.push(`High import count (${imports.length}). Changes may have a wide blast radius.`);
  }
  if (todos.length > 0) {
    risks.push(`${todos.length} TODO/FIXME marker${todos.length === 1 ? "" : "s"} found.`);
  }
  if (isTypeScript && /\bany\b/.test(content)) {
    risks.push("TypeScript file contains `any`, which can hide type errors.");
  }
  if (/\bprocess\.env\b/.test(content) || /\bos\.environ\b/.test(content)) {
    risks.push("Reads environment variables; check configuration and secret handling.");
  }
  if (exports.length === 0) {
    risks.push("No exports were detected. Confirm whether the file is an entry point or side-effect module.");
  }

  return {
    lineCount: lines.length,
    imports,
    exports,
    functions,
    todos,
    risks,
  };
}

export function dirname(path: string): string {
  const index = path.lastIndexOf("/");
  return index === -1 ? "" : path.slice(0, index);
}

export function normalizePath(path: string): string {
  const segments: string[] = [];

  for (const segment of path.split("/")) {
    if (!segment || segment === ".") {
      continue;
    }
    if (segment === "..") {
      segments.pop();
      continue;
    }
    segments.push(segment);
  }

  return segments.join("/");
}

export function resolveRelativeImport(importerPath: string, source: string): string[] {
  if (!source.startsWith(".")) {
    return [];
  }

  const base = normalizePath(`${dirname(importerPath)}/${source}`);
  if (!base) {
    return [];
  }

  const extensions = [
    "",
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".mjs",
    ".cjs",
    ".mts",
    ".cts",
    ".py",
    ".go",
    ".rs",
  ];
  const candidates = extensions.map((extension) => `${base}${extension}`);

  for (const extension of [".ts", ".tsx", ".js", ".jsx", ".py"]) {
    candidates.push(`${base}/index${extension}`);
  }

  return candidates;
}

export function extractImportSources(content: string): string[] {
  const sources = new Set<string>();
  const patterns = [
    /^\s*import\s+(?:type\s+)?(?:[^'"]*?\s+from\s+)?["']([^"']+)["']/gm,
    /require\(\s*["']([^"']+)["']\s*\)/g,
    /^\s*from\s+([A-Za-z0-9_.]+)\s+import\s+/gm,
    /^\s*import\s+([A-Za-z0-9_.]+)(?:\s+as\s+\w+)?\s*$/gm,
  ];

  for (const pattern of patterns) {
    for (const match of content.matchAll(pattern)) {
      sources.add(match[1]);
    }
  }

  return Array.from(sources);
}

function lineNumberAt(content: string, index: number): number {
  return content.slice(0, index).split(/\r?\n/).length;
}

function makeEndpoint(
  filePath: string,
  method: string,
  path: string,
  framework: DetectedEndpoint["framework"],
  content: string,
  matchIndex: number,
  signals: string[],
): DetectedEndpoint {
  return {
    method: method.toUpperCase(),
    path: path.startsWith("/") ? path : `/${path}`,
    filePath,
    framework,
    signals,
    line: lineNumberAt(content, matchIndex),
  };
}

function endpointSignals(content: string): string[] {
  const signals: string[] = [];

  if (/\breq(?:uest)?\.body\b/.test(content)) {
    signals.push("request body");
  }
  if (/\breq(?:uest)?\.query\b/.test(content)) {
    signals.push("query params");
  }
  if (/\breq(?:uest)?\.params\b/.test(content)) {
    signals.push("path params");
  }
  if (/\b(?:authorization|bearer|jwt|session)\b/i.test(content)) {
    signals.push("auth");
  }
  if (/\bz\.object\s*\(/.test(content)) {
    signals.push("zod validation");
  }
  if (/\bprisma\.[a-z]/i.test(content)) {
    signals.push("database access");
  }
  if (/\bfetch\s*\(/.test(content)) {
    signals.push("external request");
  }
  if (/\btry\s*\{/.test(content)) {
    signals.push("error handling");
  }

  return signals;
}

function nextRoutePath(base: string): string {
  const segments = base
    .split("/")
    .filter(Boolean)
    .map((segment) =>
      segment.startsWith("[") && segment.endsWith("]")
        ? `:${segment.replace(/^\[|\]$/g, "").replace(/^\.\.\./, "")}`
        : segment,
    );

  return `/${segments.join("/")}`.replace(/\/$/, "") || "/";
}

export function detectEndpoints(filePath: string, content: string): DetectedEndpoint[] {
  const endpoints: DetectedEndpoint[] = [];
  const signals = endpointSignals(content);

  const nextAppMatch = filePath.match(
    /(?:^|\/)(?:src\/)?app\/(.*\/)?route\.(?:ts|tsx|js|jsx)$/i,
  );
  if (nextAppMatch) {
    const routePath = nextRoutePath((nextAppMatch[1] ?? "").replace(/\/$/, ""));
    const methods = new Set<string>();

    for (const match of content.matchAll(
      /\bexport\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\b/g,
    )) {
      methods.add(match[1]);
    }
    for (const match of content.matchAll(
      /\bexport\s+const\s+(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\s*=/g,
    )) {
      methods.add(match[1]);
    }

    if (methods.size === 0) {
      methods.add("ANY");
    }

    for (const method of methods) {
      endpoints.push(
        makeEndpoint(filePath, method, routePath, "next-app", content, 0, signals),
      );
    }

    return endpoints;
  }

  const nextPagesMatch = filePath.match(
    /(?:^|\/)(?:src\/)?pages\/api\/(.+)\.(?:ts|tsx|js|jsx)$/i,
  );
  if (nextPagesMatch) {
    const routePath = nextRoutePath(`api/${nextPagesMatch[1]}`);
    const methods = new Set<string>();

    for (const match of content.matchAll(
      /\breq(?:uest)?\.method\s*===?\s*["'](GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)["']/g,
    )) {
      methods.add(match[1]);
    }
    for (const match of content.matchAll(
      /\bcase\s+["'](GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)["']\s*:/g,
    )) {
      methods.add(match[1]);
    }

    if (methods.size === 0) {
      methods.add("ANY");
    }

    for (const method of methods) {
      endpoints.push(
        makeEndpoint(filePath, method, routePath, "next-pages", content, 0, signals),
      );
    }

    return endpoints;
  }

  for (const match of content.matchAll(
    /\b(?:router|app)\.(get|post|put|patch|delete|options|head)\s*\(\s*(['"`])([^'"`]+)\2/g,
  )) {
    endpoints.push(
      makeEndpoint(filePath, match[1], match[3], "express", content, match.index ?? 0, signals),
    );
  }

  const controllerMatch = content.match(
    /@Controller\s*\(\s*(['"`])([^'"`]*)\1\s*\)/,
  );
  const nestBase = controllerMatch?.[2] ?? "";

  for (const match of content.matchAll(
    /@(Get|Post|Put|Patch|Delete|Options|Head)\s*\(\s*(?:['"`]([^'"`]*)['"`])?\s*\)/g,
  )) {
    const suffix = match[2] ?? "";
    endpoints.push(
      makeEndpoint(
        filePath,
        match[1],
        `${nestBase}/${suffix}`,
        "nest",
        content,
        match.index ?? 0,
        signals,
      ),
    );
  }

  for (const match of content.matchAll(
    /@(?:app|router)\.(get|post|put|patch|delete|options|head)\s*\(\s*(['"`])([^'"`]+)\2/gi,
  )) {
    endpoints.push(
      makeEndpoint(filePath, match[1], match[3], "fastapi", content, match.index ?? 0, signals),
    );
  }

  for (const match of content.matchAll(
    /@(?:app|blueprint|bp)\.route\s*\(\s*(['"`])([^'"`]+)\1([^)]*)\)/g,
  )) {
    const methodMatch = match[3].match(/methods\s*=\s*\[([^\]]+)\]/);
    const methods = methodMatch
      ? methodMatch[1]
          .split(",")
          .map((value) => value.trim().replace(/["']/g, "").toUpperCase())
          .filter(Boolean)
      : ["GET"];

    for (const method of methods) {
      endpoints.push(
        makeEndpoint(filePath, method, match[2], "flask", content, match.index ?? 0, signals),
      );
    }
  }

  const classMapping = content.match(
    /@RequestMapping\s*\(\s*(?:value\s*=\s*)?["']([^"']*)["']/,
  );
  const springBase = classMapping?.[1] ?? "";

  for (const match of content.matchAll(
    /@(Get|Post|Put|Patch|Delete|Request)Mapping\s*\(\s*(?:value\s*=\s*)?["']([^"']*)["']/g,
  )) {
    endpoints.push(
      makeEndpoint(
        filePath,
        match[1] === "Request" ? "ANY" : match[1],
        `${springBase}/${match[2]}`,
        "spring",
        content,
        match.index ?? 0,
        signals,
      ),
    );
  }

  const deduped = new Map<string, DetectedEndpoint>();
  for (const endpoint of endpoints) {
    const key = `${endpoint.method}:${endpoint.path}:${endpoint.filePath}`;
    deduped.set(key, endpoint);
  }

  return Array.from(deduped.values());
}

export function isRouteCandidate(path: string): boolean {
  if (isTestFile(path)) {
    return false;
  }

  return (
    /(?:^|\/)(?:src\/)?app\/(?:.*\/)?route\.(?:ts|tsx|js|jsx)$/i.test(path) ||
    /(?:^|\/)(?:src\/)?pages\/api\/.+\.(?:ts|tsx|js|jsx)$/i.test(path) ||
    /(?:^|\/)(?:routes?|routers?|controllers?|endpoints?|handlers?)\/.+\.(?:[cm]?[jt]sx?|py|go|rb|php|java|kt|cs)$/i.test(
      path,
    ) ||
    /(?:^|\/)(?:routes?|routers?|controllers?|endpoints?|handlers?)\.(?:[cm]?[jt]sx?|py|go|rb|php|java|kt|cs)$/i.test(
      path,
    )
  );
}

export function selectRouteCandidates(files: ExploreFile[], limit = 24): ExploreFile[] {
  return files.filter((file) => isRouteCandidate(file.path)).slice(0, limit);
}

export function getRepeatedBasenames(files: ExploreFile[], limit = 8) {
  const groups = new Map<string, ExploreFile[]>();

  for (const file of files) {
    if (!SOURCE_FILE_PATTERN.test(file.path) || isTestFile(file.path)) {
      continue;
    }
    const key = file.name.toLowerCase();
    const current = groups.get(key) ?? [];
    current.push(file);
    groups.set(key, current);
  }

  return Array.from(groups.entries())
    .filter(([, group]) => group.length > 1)
    .sort((left, right) => right[1].length - left[1].length)
    .slice(0, limit)
    .map(([name, group]) => ({ name, files: group }));
}

export function getLargestFiles(files: ExploreFile[], limit = 8): ExploreFile[] {
  return files
    .filter((file) => !file.isBinary && file.size !== null)
    .sort((left, right) => (right.size ?? 0) - (left.size ?? 0))
    .slice(0, limit);
}

export function buildModificationChecklist(
  index: RepositoryIndex,
  frameworkInfo: FrameworkInfo | null,
): ChecklistItem[] {
  const tests = index.files.filter((file) => TEST_PATH_PATTERN.test(file.path));
  const routes = index.files.filter((file) => isRouteCandidate(file.path));
  const database = index.files.filter((file) =>
    /(?:^|\/)(?:prisma|migrations?|schema|models?)\//i.test(file.path) ||
    /\.(?:prisma|sql)$/i.test(file.path),
  );
  const envFiles = index.files.filter((file) => /(^|\/)\.env/i.test(file.path));
  const manifests = index.files.filter((file) =>
    /(^|\/)(?:package\.json|requirements\.txt|pyproject\.toml|go\.mod|Cargo\.toml|pom\.xml)$/i.test(
      file.path,
    ),
  );

  const checklist: ChecklistItem[] = [
    {
      label: "Read the affected file and its callers",
      detail:
        "Use the File Explorer to read the file, then inspect the imports and dependants listed there before editing.",
      evidence: [],
    },
  ];

  if (tests.length > 0 || frameworkInfo?.hasTests) {
    checklist.push({
      label: "Run the existing tests",
      detail:
        "Test-like files were detected. Run the repository's documented test command before and after the change.",
      evidence: tests.slice(0, 4).map((file) => file.path),
    });
  }

  if (routes.length > 0) {
    checklist.push({
      label: "Check API contracts",
      detail:
        "Route or controller files were detected. Confirm request/response shapes and authorisation middleware.",
      evidence: routes.slice(0, 4).map((file) => file.path),
    });
  }

  if (database.length > 0) {
    checklist.push({
      label: "Review schema and migrations",
      detail:
        "Database-related files were detected. Plan schema changes and migrations before changing data access code.",
      evidence: database.slice(0, 4).map((file) => file.path),
    });
  }

  if (envFiles.length > 0) {
    checklist.push({
      label: "Check configuration and secrets",
      detail:
        "Environment files were detected. Update example configuration and never commit real secrets.",
      evidence: envFiles.slice(0, 4).map((file) => file.path),
    });
  }

  if (manifests.length > 0) {
    checklist.push({
      label: "Review dependency and build changes",
      detail:
        "A package manifest was detected. Update dependencies and lockfiles deliberately, then run the build.",
      evidence: manifests.slice(0, 4).map((file) => file.path),
    });
  }

  if (frameworkInfo?.hasCi) {
    checklist.push({
      label: "Let CI validate the change",
      detail:
        "CI configuration was detected. Push the change through the same pipeline that protects the main branch.",
      evidence: index.files
        .filter((file) => /(^|\/)\.github\/workflows\//i.test(file.path))
        .slice(0, 3)
        .map((file) => file.path),
    });
  }

  return checklist;
}

export function folderCategoryLabel(category: FolderCategory): string {
  return category
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function isCodeLikeExtension(extension: string | null): boolean {
  return Boolean(extension && SOURCE_EXTENSIONS.has(extension.toLowerCase()));
}

export function buildFileUrl(
  fullName: string,
  branch: string | null,
  path: string,
): string {
  const ref = branch ?? "HEAD";
  return `https://github.com/${fullName}/blob/${encodeURIComponent(ref)}/${path
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/")}`;
}

export function shortPath(path: string, max = 56): string {
  if (path.length <= max) {
    return path;
  }
  return `…${path.slice(path.length - max + 1)}`;
}
