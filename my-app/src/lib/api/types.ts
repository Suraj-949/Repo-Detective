export type AnalysisStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";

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

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface AnalysisSummary {
  id: string;
  status: AnalysisStatus;
  analyzedAt: string | null;
  createdAt: string;
  totalFiles: number;
  totalDirectories: number;
}

export interface RepositoryListItem {
  id: string;
  githubId: string | null;
  name: string;
  fullName: string;
  description: string | null;
  url: string;
  defaultBranch: string | null;
  visibility: string;
  primaryLanguage: string | null;
  stars: number;
  forks: number;
  totalFiles: number;
  status: string;
  createdAt: string;
  updatedAt: string;
  analyses: AnalysisSummary[];
}

export interface GithubAccessibleRepository {
  githubId: string;
  name: string;
  fullName: string;
  description: string | null;
  url: string;
  defaultBranch: string | null;
  visibility: "PUBLIC" | "PRIVATE" | "INTERNAL";
  primaryLanguage: string | null;
  stars: number;
  forks: number;
  updatedAt: string;
  ownerLogin: string;
  ownerId: string;
  repositoryId: string | null;
  status: string | null;
  analyses: AnalysisSummary[];
}

export interface GithubRepositoryPageMeta {
  page: number;
  limit: number;
  hasNextPage: boolean;
}

export interface GithubAppConnectionStatus {
  connected: boolean;
  installed: boolean;
  installations: Array<{
    installationId: string;
    accountId: string;
    accountLogin: string;
    accountType: string;
    suspended: boolean;
    permissions: Record<string, string> | null;
  }>;
}

export interface AnalysisResult {
  id: string;
  status: AnalysisStatus;
  summary: string | null;
  techStack: DetectedTechnology[];
  languages: LanguageStat[];
  frameworkInfo: FrameworkInfo | null;
  totalFiles: number;
  totalDirectories: number;
  analyzedAt: string | null;
  errorMessage?: string | null;
  createdAt: string;
}

interface LatestAnalysisSummary {
  id: string;
  status: AnalysisStatus;
  summary: string | null;
  totalFiles: number;
  totalDirectories: number;
  analyzedAt: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface RepositoryCommit {
  sha: string;
  message: string | null;
  author: string | null;
  committedAt: string | null;
}

export interface RepositoryOverview {
  id: string;
  name: string;
  owner: string;
  fullName: string;
  description: string | null;
  url: string;
  defaultBranch: string | null;
  visibility: string;
  primaryLanguage: string | null;
  stars: number;
  forks: number;
  fileCount: number;
  status: string;
  latestAnalysisStatus: string;
  technologies: DetectedTechnology[];
  languages: LanguageStat[];
  frameworkInfo: FrameworkInfo | null;
  latestAnalysis: LatestAnalysisSummary | null;
  latestCompletedAnalysis: AnalysisResult | null;
  analysisCount: number;
  createdAt: string;
  updatedAt: string;
  lastCommit: RepositoryCommit | null;
}

export interface RepositoryTreeNode {
  name: string;
  path: string;
  type: "FILE" | "DIRECTORY";
  size?: number | null;
  extension?: string | null;
  language?: string | null;
  isBinary?: boolean;
  children?: RepositoryTreeNode[];
}

export interface RepositoryTreeResponse {
  repository: {
    id: string;
    name: string;
    fullName: string;
  };
  analysisId: string;
  tree: RepositoryTreeNode;
  stats: {
    files: number;
    directories: number;
    nodeCount: number;
    maxDepth: number | null;
  };
}

export interface RepositoryFileEntry {
  id: string;
  path: string;
  name: string;
  extension: string | null;
  type: "FILE" | "DIRECTORY";
  size: number | null;
  language: string | null;
  isBinary: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RepositoryFilesMeta extends PaginationMeta {
  repository: {
    id: string;
    name: string;
    fullName: string;
  };
  analysisId: string;
}

export interface RepositoryFilesResponse {
  files: RepositoryFileEntry[];
  meta: RepositoryFilesMeta;
}

export interface RepositoryFileContent {
  file: {
    id: string;
    path: string;
    name: string;
    extension: string | null;
    type: string;
    size: number | null;
    language: string | null;
    isBinary: boolean;
    updatedAt: string;
  };
  content: string;
  encoding: string;
  source: "database" | "github";
}

export interface ImportRepositoryResult {
  repository: {
    id: string;
    name: string;
    fullName: string;
    url: string;
    status: string;
  };
  analysis: AnalysisResult;
  reusedRepository: boolean;
  tree: {
    files: number;
    directories: number;
    excluded: number;
    submodules: number;
    truncated: boolean;
  };
}

export interface HealthStatus {
  status: string;
  database: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface AuthUser {
  id: string;
  githubId: string;
  login: string;
  name: string | null;
  email: string | null;
  avatarUrl: string | null;
}

export interface AuthSessionResponse {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  user: AuthUser;
}

export interface ApiErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface AiSettings {
  provider: "openrouter";
  serverKeyConfigured: boolean;
  userKeyConfigured: boolean;
  keyHint: string | null;
  activeKeySource: "user" | "server" | null;
  defaultModel: string;
}

export interface SaveAiKeyResult {
  settings: AiSettings;
  validated: boolean;
  warning: string | null;
}

export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AiChatRequest {
  messages: AiChatMessage[];
  repositoryId?: string;
  filePaths?: string[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  cacheKey?: string;
}

export interface AiChatUsage {
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
}

export type AiCacheStatus = "hit" | "fresh" | "regenerated";

export interface AiChatResult {
  id: string;
  model: string;
  content: string;
  provider: "openrouter";
  usedUserKey: boolean;
  usage: AiChatUsage | null;
  cached?: boolean;
  cachedAt?: string | null;
  cacheStatus?: AiCacheStatus;
}

export type DependencyImportType = "static" | "dynamic" | "require" | "re-export";

export interface RepositoryGraphNode {
  id: string;
  path: string;
  name: string;
  directory: string;
  language: string | null;
  size: number | null;
  importCount: number;
  outgoingCount: number;
  exportedSymbols: number;
  isTest: boolean;
  isLikelyEntryPoint: boolean;
  isPotentialOrphan: boolean;
  contentAvailable: boolean;
  parseError: string | null;
}

export interface RepositoryGraphEdgeImport {
  specifier: string;
  line: number;
  importType: DependencyImportType;
  symbols: string[];
  isTypeOnly: boolean;
}

export interface RepositoryGraphEdge {
  id: string;
  source: string;
  target: string;
  imports: RepositoryGraphEdgeImport[];
  isTypeOnly: boolean;
  importTypes: DependencyImportType[];
}

export interface RepositoryGraphParseFailure {
  path: string;
  message: string;
}

export interface RepositoryGraphUnresolvedImport {
  path: string;
  specifier: string;
  line: number;
  reason: "unresolved" | "outside-root" | "excluded";
}

export interface RepositoryGraphStats {
  files: number;
  dependencies: number;
  folders: number;
  entryPoints: number;
  potentialOrphans: number;
  cycleCount: number;
  circularDependencies: string[][];
  mostImported: Array<{ path: string; incoming: number }>;
  highestOutgoing: Array<{ path: string; outgoing: number }>;
  typeOnlyDependencies: number;
  filesWithoutContent: number;
  parseFailures: RepositoryGraphParseFailure[];
  unresolvedInternalImports: RepositoryGraphUnresolvedImport[];
}

export interface RepositoryGraphResponse {
  nodes: RepositoryGraphNode[];
  edges: RepositoryGraphEdge[];
  stats: RepositoryGraphStats;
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
  options: { includeTests: boolean };
  cacheStatus: "hit" | "generated";
  generatedAt: string;
  truncated: boolean;
  skippedFiles: number;
}
