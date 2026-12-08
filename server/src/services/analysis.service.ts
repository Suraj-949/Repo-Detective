import type { GitHubRepositoryMetadata } from "./github.service.js";
import { detectLanguage } from "../utils/repository-file.js";

export type TechCategory =
  | "framework"
  | "runtime"
  | "database"
  | "orm"
  | "tooling"
  | "testing"
  | "styling"
  | "cloud"
  | "containerization"
  | "ci"
  | "library";

export interface DetectedTechnology {
  name: string;
  category: TechCategory;
  evidence: string[];
}

export interface LanguageStat {
  language: string;
  files: number;
  bytes: number;
  percentage: number;
}

export interface FrameworkInfo {
  frameworks: string[];
  packageManagers: string[];
  manifestFiles: string[];
  hasDockerfile: boolean;
  hasCi: boolean;
  hasTests: boolean;
  treeTruncated: boolean;
  detectorVersion: string;
}

export interface AnalysisInputFile {
  path: string;
  name: string;
  extension: string | null;
  size: number | null;
  type: "FILE" | "DIRECTORY";
}

export interface AnalysisOutcome {
  summary: string;
  techStack: DetectedTechnology[];
  languages: LanguageStat[];
  frameworkInfo: FrameworkInfo;
}

export const DETECTOR_VERSION = "deterministic-v1";

/**
 * Small, bounded set of manifests read during import. Each entry that exists
 * in the tree costs one GitHub API request.
 */
export const MANIFEST_FILES: readonly string[] = [
  "package.json",
  "requirements.txt",
  "pyproject.toml",
  "pom.xml",
  "build.gradle",
  "Cargo.toml",
  "go.mod",
  "Dockerfile",
];

// A collector class for detected technologies.
// It maintains a map of technology names to their corresponding DetectedTechnology objects,
// allowing for the addition of new technologies, checking for existing ones, and retrieving a sorted list of detected technologies.
class TechnologyCollector {
  private readonly technologies = new Map<string, DetectedTechnology>();

  add(name: string, category: TechCategory, evidence: string): void {
    const existing = this.technologies.get(name);

    if (!existing) {
      this.technologies.set(name, { name, category, evidence: [evidence] });
      return;
    }

    if (!existing.evidence.includes(evidence) && existing.evidence.length < 8) {
      existing.evidence.push(evidence);
    }
  }

  has(name: string): boolean {
    return this.technologies.has(name);
  }

  values(): DetectedTechnology[] {
    return [...this.technologies.values()].sort((a, b) => {
      const category = a.category.localeCompare(b.category);
      return category !== 0 ? category : a.name.localeCompare(b.name);
    });
  }
}

function parseJsonObject(value: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

// all dependency detection functions below are deterministic and do not rely on any external service or API. 
// They only analyze the content of the repository files and paths to identify technologies.

const NPM_DEPENDENCIES: Readonly<Record<string, { name: string; category: TechCategory }>> = {
  react: { name: "React", category: "framework" },
  "react-dom": { name: "React", category: "framework" },
  "react-native": { name: "React Native", category: "framework" },
  next: { name: "Next.js", category: "framework" },
  vue: { name: "Vue.js", category: "framework" },
  nuxt: { name: "Nuxt", category: "framework" },
  "@angular/core": { name: "Angular", category: "framework" },
  svelte: { name: "Svelte", category: "framework" },
  "@sveltejs/kit": { name: "SvelteKit", category: "framework" },
  astro: { name: "Astro", category: "framework" },
  remix: { name: "Remix", category: "framework" },
  gatsby: { name: "Gatsby", category: "framework" },
  express: { name: "Express", category: "framework" },
  fastify: { name: "Fastify", category: "framework" },
  koa: { name: "Koa", category: "framework" },
  "@hapi/hapi": { name: "hapi", category: "framework" },
  "@nestjs/core": { name: "NestJS", category: "framework" },
  electron: { name: "Electron", category: "runtime" },
  tailwindcss: { name: "Tailwind CSS", category: "styling" },
  bootstrap: { name: "Bootstrap", category: "styling" },
  "@mui/material": { name: "Material UI", category: "styling" },
  "@chakra-ui/react": { name: "Chakra UI", category: "styling" },
  "@reduxjs/toolkit": { name: "Redux", category: "library" },
  redux: { name: "Redux", category: "library" },
  zustand: { name: "Zustand", category: "library" },
  mobx: { name: "MobX", category: "library" },
  axios: { name: "Axios", category: "library" },
  "socket.io": { name: "Socket.IO", category: "library" },
  graphql: { name: "GraphQL", category: "library" },
  "@apollo/server": { name: "Apollo GraphQL", category: "library" },
  "apollo-server": { name: "Apollo GraphQL", category: "library" },
  "@trpc/server": { name: "tRPC", category: "library" },
  prisma: { name: "Prisma", category: "orm" },
  "@prisma/client": { name: "Prisma", category: "orm" },
  "drizzle-orm": { name: "Drizzle ORM", category: "orm" },
  typeorm: { name: "TypeORM", category: "orm" },
  sequelize: { name: "Sequelize", category: "orm" },
  mongoose: { name: "Mongoose", category: "orm" },
  pg: { name: "PostgreSQL", category: "database" },
  mysql2: { name: "MySQL", category: "database" },
  sqlite3: { name: "SQLite", category: "database" },
  redis: { name: "Redis", category: "database" },
  ioredis: { name: "Redis", category: "database" },
  jest: { name: "Jest", category: "testing" },
  vitest: { name: "Vitest", category: "testing" },
  mocha: { name: "Mocha", category: "testing" },
  "@playwright/test": { name: "Playwright", category: "testing" },
  cypress: { name: "Cypress", category: "testing" },
  eslint: { name: "ESLint", category: "tooling" },
  prettier: { name: "Prettier", category: "tooling" },
  vite: { name: "Vite", category: "tooling" },
  webpack: { name: "Webpack", category: "tooling" },
  turbo: { name: "Turborepo", category: "tooling" },
  nx: { name: "Nx", category: "tooling" },
  "@storybook/react": { name: "Storybook", category: "tooling" },
};

const NPM_SCOPE_RULES: readonly { prefix: string; name: string; category: TechCategory }[] = [
  { prefix: "@angular/", name: "Angular", category: "framework" },
  { prefix: "@nestjs/", name: "NestJS", category: "framework" },
  { prefix: "@aws-sdk/", name: "AWS SDK", category: "cloud" },
  { prefix: "@mui/", name: "Material UI", category: "styling" },
  { prefix: "@radix-ui/", name: "Radix UI", category: "styling" },
  { prefix: "@tanstack/", name: "TanStack", category: "library" },
];

const PYTHON_PACKAGES: Readonly<Record<string, { name: string; category: TechCategory }>> = {
  django: { name: "Django", category: "framework" },
  djangorestframework: { name: "Django REST Framework", category: "framework" },
  flask: { name: "Flask", category: "framework" },
  fastapi: { name: "FastAPI", category: "framework" },
  streamlit: { name: "Streamlit", category: "framework" },
  "pytest": { name: "pytest", category: "testing" },
  sqlalchemy: { name: "SQLAlchemy", category: "orm" },
  alembic: { name: "Alembic", category: "orm" },
  pydantic: { name: "Pydantic", category: "library" },
  pandas: { name: "pandas", category: "library" },
  numpy: { name: "NumPy", category: "library" },
  torch: { name: "PyTorch", category: "library" },
  tensorflow: { name: "TensorFlow", category: "library" },
  "scikit-learn": { name: "scikit-learn", category: "library" },
  celery: { name: "Celery", category: "library" },
  jupyter: { name: "Jupyter", category: "tooling" },
};

const GO_MODULES: readonly { prefix: string; name: string; category: TechCategory }[] = [
  { prefix: "github.com/gin-gonic/gin", name: "Gin", category: "framework" },
  { prefix: "github.com/labstack/echo", name: "Echo", category: "framework" },
  { prefix: "github.com/gofiber/fiber", name: "Fiber", category: "framework" },
  { prefix: "github.com/spf13/cobra", name: "Cobra", category: "library" },
  { prefix: "gorm.io/gorm", name: "GORM", category: "orm" },
];

const CARGO_CRATES: readonly { prefix: string; name: string; category: TechCategory }[] = [
  { prefix: "actix-web", name: "Actix Web", category: "framework" },
  { prefix: "axum", name: "Axum", category: "framework" },
  { prefix: "rocket", name: "Rocket", category: "framework" },
  { prefix: "tauri", name: "Tauri", category: "framework" },
  { prefix: "tokio", name: "Tokio", category: "runtime" },
  { prefix: "serde", name: "Serde", category: "library" },
  { prefix: "diesel", name: "Diesel", category: "orm" },
  { prefix: "sqlx", name: "SQLx", category: "database" },
];

function addNpmDependencies(
  collector: TechnologyCollector,
  packageJson: string,
  manifestLabel: string,
): string[] {
  const parsed = parseJsonObject(packageJson);

  if (!parsed) {
    return [];
  }

  const packageManagers: string[] = [];
  const dependencySections = ["dependencies", "devDependencies", "peerDependencies"] as const;

  for (const section of dependencySections) {
    const dependencies = parsed[section];

    if (typeof dependencies !== "object" || dependencies === null || Array.isArray(dependencies)) {
      continue;
    }

    for (const dependencyName of Object.keys(dependencies)) {
      const mapped = NPM_DEPENDENCIES[dependencyName];
      if (mapped) {
        collector.add(mapped.name, mapped.category, `${manifestLabel}:${section}`);
        continue;
      }

      const scoped = NPM_SCOPE_RULES.find((rule) => dependencyName.startsWith(rule.prefix));
      if (scoped) {
        collector.add(scoped.name, scoped.category, `${manifestLabel}:${section}`);
      }
    }
  }

  const packageManagerField = parsed.packageManager;
  if (typeof packageManagerField === "string") {
    const managerName = packageManagerField.split("@")[0];
    if (managerName) {
      packageManagers.push(managerName);
      collector.add(managerName, "tooling", `${manifestLabel}:packageManager`);
    }
  }

  // A framework's own repository does not depend on itself. Detect the package
  // name so repos like expressjs/express or facebook/react identify their stack.
  const ownName = parsed.name;
  if (typeof ownName === "string" && ownName.length > 0) {
    const mapped = NPM_DEPENDENCIES[ownName];
    if (mapped) {
      collector.add(mapped.name, mapped.category, `${manifestLabel}:name`);
    } else {
      const scoped = NPM_SCOPE_RULES.find((rule) => ownName.startsWith(rule.prefix));
      if (scoped) {
        collector.add(scoped.name, scoped.category, `${manifestLabel}:name`);
      }
    }
  }

  if (parsed.workspaces !== undefined) {
    collector.add("Monorepo", "tooling", `${manifestLabel}:workspaces`);
  }

  if (collector.has("React") === false && collector.has("Next.js")) {
    // Next.js implies React; add it explicitly for a clearer stack summary.
    collector.add("React", "framework", "Next.js (implied dependency)");
  }

  return packageManagers;
}

function addPythonDependencies(
  collector: TechnologyCollector,
  text: string,
  manifestLabel: string,
): void {
  const lower = text.toLowerCase();

  for (const [packageName, mapped] of Object.entries(PYTHON_PACKAGES)) {
    const escaped = packageName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`(^|[\\s"'=<>~^\\[,;])${escaped}([\\s"'=<>~^\\],;]|$)`, "m");

    if (pattern.test(lower)) {
      collector.add(mapped.name, mapped.category, manifestLabel);
    }
  }
}

function addGoDependencies(
  collector: TechnologyCollector,
  text: string,
  manifestLabel: string,
): void {
  for (const rule of GO_MODULES) {
    if (text.includes(rule.prefix)) {
      collector.add(rule.name, rule.category, manifestLabel);
    }
  }
}

function addCargoDependencies(
  collector: TechnologyCollector,
  text: string,
  manifestLabel: string,
): void {
  for (const rule of CARGO_CRATES) {
    const pattern = new RegExp(`(^|\\n)\\s*${rule.prefix.replace(/[-]/g, "\\-")}\\s*=`, "m");
    if (pattern.test(text)) {
      collector.add(rule.name, rule.category, manifestLabel);
    }
  }
}

function addJvmDependencies(
  collector: TechnologyCollector,
  text: string,
  manifestLabel: string,
): void {
  if (/spring-boot/.test(text)) {
    collector.add("Spring Boot", "framework", manifestLabel);
  }
  if (/hibernate-core/.test(text)) {
    collector.add("Hibernate", "orm", manifestLabel);
  }
  if (/junit/.test(text)) {
    collector.add("JUnit", "testing", manifestLabel);
  }
}

function addDockerfileRuntime(
  collector: TechnologyCollector,
  text: string,
  manifestLabel: string,
): void {
  const match = /^\s*FROM\s+([^\s#]+)/im.exec(text);
  const image = match?.[1]?.toLowerCase() ?? "";

  if (!image) {
    return;
  }

  if (image.includes("node")) collector.add("Node.js", "runtime", `${manifestLabel}:FROM`);
  else if (image.includes("python")) collector.add("Python", "runtime", `${manifestLabel}:FROM`);
  else if (image.includes("openjdk") || image.includes("eclipse-temurin") || image.includes("java")) {
    collector.add("Java", "runtime", `${manifestLabel}:FROM`);
  } else if (image.includes("golang")) collector.add("Go", "runtime", `${manifestLabel}:FROM`);
  else if (image.includes("rust")) collector.add("Rust", "runtime", `${manifestLabel}:FROM`);
  else if (image.includes("ruby")) collector.add("Ruby", "runtime", `${manifestLabel}:FROM`);
  else if (image.includes("php")) collector.add("PHP", "runtime", `${manifestLabel}:FROM`);
  else if (image.includes("dotnet")) collector.add(".NET", "runtime", `${manifestLabel}:FROM`);
}



// Detects technologies from a list of file paths in a repository. 
// It checks for the presence of specific files and patterns that indicate the use of certain frameworks, 
// runtimes, package managers, containerization tools, CI/CD systems, and testing frameworks. 
// The function collects detected technologies and returns information about package managers, Dockerfile presence, CI/CD configuration, and test files.
function detectFromPaths(
  collector: TechnologyCollector,
  filePaths: readonly string[],
): {
  packageManagers: string[];
  hasDockerfile: boolean;
  hasCi: boolean;
  hasTests: boolean;
} {
  const pathSet = new Set(filePaths);
  const packageManagers: string[] = [];
  let hasDockerfile = false;
  let hasCi = false;
  let hasTests = false;

  const addIfPresent = (
    match: (path: string) => boolean,
    name: string,
    category: TechCategory,
    evidence: string,
  ): void => {
    const foundPath = filePaths.find(match);
    if (foundPath) {
      collector.add(name, category, `${evidence}:${foundPath}`);
    }
  };

  if (pathSet.has("package.json")) {
    collector.add("Node.js", "runtime", "package.json");
  }
  if (pathSet.has("package-lock.json")) {
    packageManagers.push("npm");
    collector.add("npm", "tooling", "package-lock.json");
  }
  if (pathSet.has("yarn.lock")) {
    packageManagers.push("Yarn");
    collector.add("Yarn", "tooling", "yarn.lock");
  }
  if (pathSet.has("pnpm-lock.yaml")) {
    packageManagers.push("pnpm");
    collector.add("pnpm", "tooling", "pnpm-lock.yaml");
  }
  if (pathSet.has("bun.lockb") || pathSet.has("bun.lock")) {
    packageManagers.push("Bun");
    collector.add("Bun", "runtime", "bun.lockb");
  }
  if (pathSet.has("poetry.lock")) {
    packageManagers.push("Poetry");
    collector.add("Poetry", "tooling", "poetry.lock");
  }
  if (pathSet.has("requirements.txt")) {
    packageManagers.push("pip");
    collector.add("pip", "tooling", "requirements.txt");
  }
  if (pathSet.has("Pipfile")) {
    packageManagers.push("Pipenv");
    collector.add("Pipenv", "tooling", "Pipfile");
  }
  if (pathSet.has("go.mod")) {
    packageManagers.push("Go Modules");
    collector.add("Go Modules", "tooling", "go.mod");
  }
  if (pathSet.has("Cargo.toml")) {
    packageManagers.push("Cargo");
    collector.add("Cargo", "tooling", "Cargo.toml");
  }
  if (pathSet.has("pom.xml")) {
    packageManagers.push("Maven");
    collector.add("Maven", "tooling", "pom.xml");
  }
  if (pathSet.has("build.gradle") || pathSet.has("build.gradle.kts")) {
    packageManagers.push("Gradle");
    collector.add("Gradle", "tooling", "build.gradle");
  }
  if (pathSet.has("composer.json")) {
    packageManagers.push("Composer");
    collector.add("Composer", "tooling", "composer.json");
  }
  if (pathSet.has("Gemfile")) {
    packageManagers.push("Bundler");
    collector.add("Bundler", "tooling", "Gemfile");
  }
  if (pathSet.has("pubspec.yaml")) {
    collector.add("Flutter", "framework", "pubspec.yaml");
  }

  if (
    pathSet.has("Dockerfile") ||
    filePaths.some((path) => /(^|\/)Dockerfile(\.[^/]+)?$/.test(path))
  ) {
    hasDockerfile = true;
    collector.add("Docker", "containerization", "Dockerfile");
  }
  if (pathSet.has("docker-compose.yml") || pathSet.has("docker-compose.yaml")) {
    collector.add("Docker Compose", "containerization", "docker-compose.yml");
  }

  if (filePaths.some((path) => path.startsWith(".github/workflows/"))) {
    hasCi = true;
    collector.add("GitHub Actions", "ci", ".github/workflows");
  }
  if (pathSet.has(".gitlab-ci.yml")) {
    hasCi = true;
    collector.add("GitLab CI", "ci", ".gitlab-ci.yml");
  }
  if (pathSet.has("Jenkinsfile")) {
    hasCi = true;
    collector.add("Jenkins", "ci", "Jenkinsfile");
  }

  if (
    filePaths.some((path) =>
      /(^|\/)(__tests__|tests?|spec|cypress|e2e)(\/|$)/i.test(path),
    ) ||
    filePaths.some((path) => /\.(test|spec)\.[a-z0-9]+$/i.test(path))
  ) {
    hasTests = true;
  }

  addIfPresent((path) => /(^|\/)next\.config\.[a-z]+$/i.test(path), "Next.js", "framework", "config");
  addIfPresent((path) => /(^|\/)nuxt\.config\.[a-z]+$/i.test(path), "Nuxt", "framework", "config");
  addIfPresent((path) => /(^|\/)angular\.json$/i.test(path), "Angular", "framework", "config");
  addIfPresent((path) => /(^|\/)svelte\.config\.[a-z]+$/i.test(path), "Svelte", "framework", "config");
  addIfPresent((path) => /(^|\/)astro\.config\.[a-z]+$/i.test(path), "Astro", "framework", "config");
  addIfPresent((path) => /(^|\/)vite\.config\.[a-z]+$/i.test(path), "Vite", "tooling", "config");
  addIfPresent((path) => /(^|\/)webpack\.config\.[a-z]+$/i.test(path), "Webpack", "tooling", "config");
  addIfPresent((path) => /(^|\/)tailwind\.config\.[a-z]+$/i.test(path), "Tailwind CSS", "styling", "config");
  addIfPresent((path) => /(^|\/)jest\.config\.[a-z]+$/i.test(path), "Jest", "testing", "config");
  addIfPresent((path) => /(^|\/)vitest\.config\.[a-z]+$/i.test(path), "Vitest", "testing", "config");
  addIfPresent((path) => /(^|\/)playwright\.config\.[a-z]+$/i.test(path), "Playwright", "testing", "config");
  addIfPresent((path) => /(^|\/)cypress\.config\.[a-z]+$/i.test(path), "Cypress", "testing", "config");
  addIfPresent((path) => /(^|\/)(eslint\.config\.[a-z]+|\.eslintrc(\.[a-z]+)?)$/i.test(path), "ESLint", "tooling", "config");
  addIfPresent((path) => /(^|\/)(prettier\.config\.[a-z]+|\.prettierrc(\.[a-z]+)?)$/i.test(path), "Prettier", "tooling", "config");
  addIfPresent((path) => /(^|\/)prisma\/schema\.prisma$/i.test(path), "Prisma", "orm", "schema");
  addIfPresent((path) => /\.tf$/i.test(path), "Terraform", "cloud", "infrastructure");
  addIfPresent((path) => /(^|\/)kustomization\.ya?ml$/i.test(path), "Kubernetes", "cloud", "manifest");
  addIfPresent((path) => /(^|\/)Chart\.yaml$/i.test(path), "Helm", "cloud", "Chart.yaml");
  addIfPresent((path) => /(^|\/)serverless\.ya?ml$/i.test(path), "Serverless Framework", "cloud", "config");
  addIfPresent((path) => /(^|\/)cdk\.json$/i.test(path), "AWS CDK", "cloud", "config");
  addIfPresent((path) => /(^|\/)firebase\.json$/i.test(path), "Firebase", "cloud", "config");
  addIfPresent((path) => /(^|\/)vercel\.json$/i.test(path), "Vercel", "cloud", "config");
  addIfPresent((path) => /(^|\/)netlify\.toml$/i.test(path), "Netlify", "cloud", "config");
  addIfPresent((path) => /(^|\/)kubernetes\//i.test(path), "Kubernetes", "cloud", "directory");
  addIfPresent((path) => /(^|\/)k8s\//i.test(path), "Kubernetes", "cloud", "directory");
  addIfPresent((path) => /(^|\/)(turbo\.json|nx\.json)$/i.test(path), "Monorepo", "tooling", "config");
  addIfPresent((path) => /(^|\/)Makefile$/i.test(path), "Make", "tooling", "Makefile");
  addIfPresent((path) => /(^|\/)CMakeLists\.txt$/i.test(path), "CMake", "tooling", "CMakeLists.txt");
  addIfPresent((path) => /\.csproj$|\.sln$/i.test(path), ".NET", "framework", "project");
  addIfPresent((path) => /(^|\/)AndroidManifest\.xml$/i.test(path), "Android", "framework", "manifest");
  addIfPresent((path) => /(^|\/)Package\.swift$/i.test(path), "Swift Package Manager", "tooling", "Package.swift");
  addIfPresent((path) => /(^|\/)Podfile$/i.test(path), "CocoaPods", "tooling", "Podfile");
  addIfPresent((path) => /(^|\/)mix\.exs$/i.test(path), "Elixir Mix", "tooling", "mix.exs");

  return { packageManagers, hasDockerfile, hasCi, hasTests };
}


// Builds language statistics from a list of analysis input files. 
// It counts the number of files and total bytes for each detected programming language, 
// calculates the percentage of each language in the repository, and returns a sorted array of language statistics limited to the top 20 languages.
function buildLanguageStats(files: readonly AnalysisInputFile[]): LanguageStat[] {
  const stats = new Map<string, { files: number; bytes: number }>();
  let totalBytes = 0;
  let totalFiles = 0;

  for (const file of files) {
    if (file.type !== "FILE") {
      continue;
    }

    const language = detectLanguage(file.path);

    if (!language) {
      continue;
    }

    const size = file.size ?? 0;
    const current = stats.get(language) ?? { files: 0, bytes: 0 };
    current.files += 1;
    current.bytes += size;
    stats.set(language, current);
    totalBytes += size;
    totalFiles += 1;
  }

  return [...stats.entries()]
    .map(([language, value]) => ({
      language,
      files: value.files,
      bytes: value.bytes,
      percentage:
        totalBytes > 0
          ? Math.round((value.bytes / totalBytes) * 1000) / 10
          : Math.round((value.files / Math.max(totalFiles, 1)) * 1000) / 10,
    }))
    .sort((a, b) => b.bytes - a.bytes || b.files - a.files || a.language.localeCompare(b.language))
    .slice(0, 20);
}

export interface DetectTechnologiesParams {
  metadata: GitHubRepositoryMetadata;
  files: readonly AnalysisInputFile[];
  manifests: ReadonlyMap<string, string>;
  treeTruncated: boolean;
}

/**
 * Deterministic technology detection. No LLM calls: results come from GitHub
 * metadata, repository filenames and a small set of parsed manifest files.
 */
export function detectTechnologies(params: DetectTechnologiesParams): AnalysisOutcome {
  const collector = new TechnologyCollector();
  const filePaths = params.files.filter((file) => file.type === "FILE").map((file) => file.path);

  const pathResult = detectFromPaths(collector, filePaths);
  const packageManagers = new Set(pathResult.packageManagers);
  const manifestFiles: string[] = [];

  for (const manifestPath of MANIFEST_FILES) {
    const content = params.manifests.get(manifestPath);

    if (content === undefined) {
      continue;
    }

    manifestFiles.push(manifestPath);

    switch (manifestPath) {
      case "package.json": {
        for (const manager of addNpmDependencies(collector, content, manifestPath)) {
          packageManagers.add(manager);
        }
        break;
      }
      case "requirements.txt":
      case "pyproject.toml": {
        addPythonDependencies(collector, content, manifestPath);
        break;
      }
      case "go.mod": {
        addGoDependencies(collector, content, manifestPath);
        break;
      }
      case "Cargo.toml": {
        addCargoDependencies(collector, content, manifestPath);
        break;
      }
      case "pom.xml":
      case "build.gradle": {
        addJvmDependencies(collector, content, manifestPath);
        break;
      }
      case "Dockerfile": {
        addDockerfileRuntime(collector, content, manifestPath);
        break;
      }
      default:
        break;
    }
  }

  const languages = buildLanguageStats(params.files);

  const technologies = collector.values();
  const frameworks = technologies
    .filter((technology) => technology.category === "framework")
    .map((technology) => technology.name);
  const totalFiles = params.files.filter((file) => file.type === "FILE").length;
  const totalDirectories = params.files.filter((file) => file.type === "DIRECTORY").length;

  const summaryParts: string[] = [];
  summaryParts.push(
    `${params.metadata.fullName} is a ${params.metadata.primaryLanguage ?? "multi-language"} repository with ${totalFiles} tracked file(s) across ${totalDirectories} directory/directories.`,
  );

  if (technologies.length > 0) {
    summaryParts.push(
      `Detected technologies: ${technologies.slice(0, 10).map((technology) => technology.name).join(", ")}.`,
    );
  }

  if (params.treeTruncated) {
    summaryParts.push(
      "The GitHub tree response was truncated, so this inventory may be incomplete.",
    );
  }

  const frameworkInfo: FrameworkInfo = {
    frameworks,
    packageManagers: [...packageManagers].sort((a, b) => a.localeCompare(b)),
    manifestFiles,
    hasDockerfile: pathResult.hasDockerfile,
    hasCi: pathResult.hasCi,
    hasTests: pathResult.hasTests,
    treeTruncated: params.treeTruncated,
    detectorVersion: DETECTOR_VERSION,
  };

  return {
    summary: summaryParts.join(" "),
    techStack: technologies,
    languages,
    frameworkInfo,
  };
}
