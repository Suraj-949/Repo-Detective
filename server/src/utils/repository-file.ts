/**
 * Directory names that are never useful for understanding a repository's
 * source structure: dependency caches, VCS data and build/generated outputs.
 * A path is excluded when any of its segments matches.
 */
export const EXCLUDED_DIRECTORY_NAMES: ReadonlySet<string> = new Set([
  ".git",
  ".hg",
  ".svn",
  ".next",
  ".nuxt",
  ".output",
  ".svelte-kit",
  ".angular",
  ".turbo",
  ".parcel-cache",
  ".cache",
  ".idea",
  ".vscode",
  ".gradle",
  ".terraform",
  ".serverless",
  "__pycache__",
  "__pypackages__",
  ".pytest_cache",
  ".mypy_cache",
  ".ruff_cache",
  ".tox",
  ".venv",
  "venv",
  "node_modules",
  "bower_components",
  "jspm_packages",
  "vendor",
  "dist",
  "build",
  "out",
  "target",
  "bin",
  "obj",
  "coverage",
  ".nyc_output",
  "Pods",
  "Carthage",
  "DerivedData",
  "tmp",
  "temp",
  ".tmp",
]);

/**
 * Files that commonly contain credentials. They are never persisted, not even
 * as metadata, so their paths cannot be used to probe the repository.
 */
const SECRET_FILE_PATTERNS: readonly RegExp[] = [
  /^\.env(\..+)?$/i,
  /^\.envrc$/i,
  /^\.npmrc$/i,
  /^\.pypirc$/i,
  /^\.netrc$/i,
  /^\.git-credentials$/i,
  /^\.htpasswd$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i,
  /\.(pem|key|p12|pfx|jks|keystore|ppk)$/i,
  /^secrets?\.(json|ya?ml|toml|properties|txt)$/i,
  /^credentials(\.json)?$/i,
  /^service[-_]?account.*\.json$/i,
  /^firebase-adminsdk.*\.json$/i,
  /^terraform\.tfstate(\.backup)?$/i,
  /^\.terraformrc$/i,
  /^\.dockerconfigjson$/i,
  /^\.kubeconfig$/i,
];

const SECRET_PATH_PATTERNS: readonly RegExp[] = [
  /(^|\/)\.aws\/credentials$/i,
  /(^|\/)\.docker\/config\.json$/i,
  /(^|\/)\.kube\/config$/i,
];

/**
 * Common binary file extensions. These files keep their metadata in the tree
 * (so the explorer can show them) but their content is never downloaded or
 * stored.
 */
const BINARY_EXTENSIONS: ReadonlySet<string> = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "bmp",
  "ico",
  "webp",
  "avif",
  "tif",
  "tiff",
  "psd",
  "ai",
  "svgz",
  "heic",
  "pdf",
  "zip",
  "tar",
  "gz",
  "tgz",
  "bz2",
  "xz",
  "7z",
  "rar",
  "jar",
  "war",
  "ear",
  "class",
  "exe",
  "dll",
  "so",
  "dylib",
  "node",
  "wasm",
  "o",
  "a",
  "lib",
  "bin",
  "dat",
  "db",
  "sqlite",
  "sqlite3",
  "mp3",
  "wav",
  "ogg",
  "flac",
  "aac",
  "m4a",
  "mp4",
  "mov",
  "avi",
  "mkv",
  "webm",
  "wmv",
  "flv",
  "ttf",
  "otf",
  "woff",
  "woff2",
  "eot",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "epub",
  "iso",
  "dmg",
  "msi",
  "deb",
  "rpm",
  "apk",
  "ipa",
  "pkl",
  "npy",
  "npz",
  "pt",
  "pth",
  "onnx",
  "h5",
  "pyc",
  "pyo",
]);

const LANGUAGE_BY_EXTENSION: Readonly<Record<string, string>> = {
  ts: "TypeScript",
  tsx: "TypeScript",
  mts: "TypeScript",
  cts: "TypeScript",
  js: "JavaScript",
  jsx: "JavaScript",
  mjs: "JavaScript",
  cjs: "JavaScript",
  py: "Python",
  pyi: "Python",
  rb: "Ruby",
  go: "Go",
  rs: "Rust",
  java: "Java",
  kt: "Kotlin",
  kts: "Kotlin",
  c: "C",
  h: "C",
  cpp: "C++",
  cc: "C++",
  cxx: "C++",
  hpp: "C++",
  hh: "C++",
  hxx: "C++",
  cs: "C#",
  fs: "F#",
  fsx: "F#",
  php: "PHP",
  swift: "Swift",
  m: "Objective-C",
  mm: "Objective-C++",
  scala: "Scala",
  sc: "Scala",
  sh: "Shell",
  bash: "Shell",
  zsh: "Shell",
  ksh: "Shell",
  fish: "Shell",
  ps1: "PowerShell",
  psm1: "PowerShell",
  sql: "SQL",
  html: "HTML",
  htm: "HTML",
  css: "CSS",
  scss: "SCSS",
  sass: "Sass",
  less: "Less",
  vue: "Vue",
  svelte: "Svelte",
  astro: "Astro",
  dart: "Dart",
  lua: "Lua",
  r: "R",
  ex: "Elixir",
  exs: "Elixir",
  erl: "Erlang",
  hrl: "Erlang",
  hs: "Haskell",
  clj: "Clojure",
  cljs: "Clojure",
  cljc: "Clojure",
  ml: "OCaml",
  mli: "OCaml",
  pl: "Perl",
  pm: "Perl",
  jl: "Julia",
  nim: "Nim",
  zig: "Zig",
  sol: "Solidity",
  groovy: "Groovy",
  gradle: "Groovy",
  tf: "HCL",
  tfvars: "HCL",
  hcl: "HCL",
  proto: "Protocol Buffers",
  yml: "YAML",
  yaml: "YAML",
  json: "JSON",
  jsonc: "JSON",
  md: "Markdown",
  mdx: "Markdown",
  markdown: "Markdown",
  toml: "TOML",
  xml: "XML",
  ini: "INI",
  cfg: "INI",
  graphql: "GraphQL",
  gql: "GraphQL",
  ipynb: "Jupyter Notebook",
  tex: "TeX",
  asm: "Assembly",
  s: "Assembly",
  v: "V",
  vhd: "VHDL",
  vhdl: "VHDL",
  sv: "SystemVerilog",
  svh: "SystemVerilog",
  cmake: "CMake",
  cr: "Crystal",
  d: "D",
  pas: "Pascal",
  f: "Fortran",
  f90: "Fortran",
  f95: "Fortran",
  cob: "COBOL",
  cbl: "COBOL",
  tcl: "Tcl",
  vim: "Vim Script",
  bat: "Batch",
  cmd: "Batch",
  hbs: "Handlebars",
  ejs: "EJS",
  pug: "Pug",
  haml: "Haml",
  razor: "Razor",
  cshtml: "Razor",
  vb: "Visual Basic",
  vbs: "VBScript",
  applescript: "AppleScript",
};

const SPECIAL_FILENAMES: Readonly<Record<string, string>> = {
  dockerfile: "Dockerfile",
  makefile: "Makefile",
  "cmakelists.txt": "CMake",
  "gemfile": "Ruby",
  "rakefile": "Ruby",
  "vagrantfile": "Ruby",
  "jenkinsfile": "Groovy",
  "procfile": "Procfile",
  "justfile": "Just",
  "brewfile": "Ruby",
};

export function getFileName(path: string): string {
  const segments = path.split("/");
  return segments[segments.length - 1] ?? path;
}

export function getExtension(fileName: string): string | null {
  const lastDot = fileName.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === fileName.length - 1) {
    return null;
  }
  return fileName.slice(lastDot + 1).toLowerCase();
}

export function detectLanguage(path: string): string | null {
  const fileName = getFileName(path);
  const special = SPECIAL_FILENAMES[fileName.toLowerCase()];
  if (special) {
    return special;
  }
  const extension = getExtension(fileName);
  return extension ? (LANGUAGE_BY_EXTENSION[extension] ?? null) : null;
}

export function hasBinaryExtension(path: string): boolean {
  const extension = getExtension(getFileName(path));
  return extension ? BINARY_EXTENSIONS.has(extension) : false;
}

export function isSecretLikePath(path: string): boolean {
  const fileName = getFileName(path);
  return (
    SECRET_FILE_PATTERNS.some((pattern) => pattern.test(fileName)) ||
    SECRET_PATH_PATTERNS.some((pattern) => pattern.test(path))
  );
}

export function isExcludedDirectorySegment(segment: string): boolean {
  return EXCLUDED_DIRECTORY_NAMES.has(segment);
}

/**
 * Returns true when a path should not be persisted as a tree node.
 */
export function isExcludedRepositoryPath(path: string, type: "FILE" | "DIRECTORY"): boolean {
  const segments = path.split("/");

  // The last segment is the entry itself for files, but for a directory the
  // last segment is still a directory name.
  const directorySegments = type === "DIRECTORY" ? segments : segments.slice(0, -1);

  if (directorySegments.some((segment) => isExcludedDirectorySegment(segment))) {
    return true;
  }

  if (type === "DIRECTORY") {
    const last = segments[segments.length - 1];
    return last ? isExcludedDirectorySegment(last) : true;
  }

  return isSecretLikePath(path);
}

/**
 * Heuristic binary check for downloaded bytes. Null bytes and a high ratio of
 * control characters are treated as binary.
 */
export function looksBinary(buffer: Buffer): boolean {
  if (buffer.length === 0) {
    return false;
  }

  const sampleSize = Math.min(buffer.length, 8_000);
  let controlBytes = 0;

  for (let index = 0; index < sampleSize; index += 1) {
    const byte = buffer[index] ?? 0;

    if (byte === 0) {
      return true;
    }

    const isAllowedWhitespace = byte === 9 || byte === 10 || byte === 13;
    const isControl = byte < 32 && !isAllowedWhitespace;

    if (isControl) {
      controlBytes += 1;
    }
  }

  if (controlBytes / sampleSize > 0.05) {
    return true;
  }

  // Invalid UTF-8 usually produces a large number of replacement characters.
  const decoded = buffer.toString("utf8");
  const replacementCount = (decoded.match(/\uFFFD/g) ?? []).length;
  return decoded.length > 0 && replacementCount / decoded.length > 0.02;
}

export function detectContentLanguage(path: string, content: string): string | null {
  const byPath = detectLanguage(path);
  if (byPath) {
    return byPath;
  }

  const firstLine = content.split(/\r?\n/, 1)[0]?.trim() ?? "";
  if (firstLine.startsWith("#!")) {
    const lower = firstLine.toLowerCase();
    if (lower.includes("python")) return "Python";
    if (lower.includes("node")) return "JavaScript";
    if (lower.includes("ruby")) return "Ruby";
    if (lower.includes("bash") || lower.includes("/sh")) return "Shell";
    if (lower.includes("perl")) return "Perl";
  }

  return null;
}
