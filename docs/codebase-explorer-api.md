# Repo Detective — Codebase Explorer API

Backend foundation for Codebase Explorer and GitHub sign-in. Imports public
GitHub repositories, stores file-tree metadata, produces deterministic
repository analysis, and issues JWT access tokens with rotating refresh
sessions. No LLM, graph visualizer, interview-prep, contribution-guide or RAG
features are implemented.

## Stack

- Node.js + TypeScript (ES modules)
- Express 5
- Prisma ORM 7 with `@prisma/adapter-pg` and `pg`
- PostgreSQL 18
- Zod 4 validation
- Helmet, CORS, express-rate-limit
- GitHub OAuth, JOSE JWT access tokens, hashed refresh sessions

## Backend layout

```
server/
├── prisma/
│   ├── schema.prisma
│   └── migrations/
│       ├── <timestamp>_init_codebase_explorer/migration.sql
│       └── <timestamp>_add_github_auth/migration.sql
├── src/
│   ├── config/
│   │   ├── database.ts        # Prisma client + pg adapter singleton
│   │   └── env.ts             # Validated environment variables
│   ├── controllers/
│   │   ├── auth.controller.ts
│   │   └── repository.controller.ts
│   ├── services/
│   │   ├── auth.service.ts            # GitHub OAuth, JWTs + refresh sessions
│   │   ├── github.service.ts          # All GitHub REST API calls
│   │   ├── repository.service.ts      # Import + read use cases
│   │   ├── repository-tree.service.ts # Tree filtering + nested tree builder
│   │   └── analysis.service.ts        # Deterministic technology detection
│   ├── routes/
│   │   ├── auth.routes.ts
│   │   └── repository.routes.ts
│   ├── middleware/
│   │   ├── auth.middleware.ts
│   │   ├── error.middleware.ts
│   │   └── not-found.middleware.ts
│   ├── validators/
│   │   └── repository.validator.ts
│   ├── utils/
│   │   ├── async-handler.ts
│   │   ├── github-url.ts
│   │   ├── http-error.ts
│   │   └── repository-file.ts
│   ├── app.ts
│   └── server.ts
├── generated/prisma/          # Generated Prisma client (git-ignored)
├── prisma.config.ts
├── .env                       # Local secrets (git-ignored)
└── .env.example
```

## Environment

Copy `server/.env.example` to `server/.env` and set real values.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | — | PostgreSQL connection string |
| `PORT` | no | `5000` | HTTP port |
| `GITHUB_TOKEN` | no | — | Raises GitHub API limit from 60 to 5,000 req/hour |
| `GITHUB_CLIENT_ID` | auth | — | GitHub OAuth App client ID |
| `GITHUB_CLIENT_SECRET` | auth | — | GitHub OAuth App client secret |
| `GITHUB_CALLBACK_URL` | no | `http://localhost:5000/api/auth/github/callback` | OAuth App callback URL |
| `JWT_ACCESS_SECRET` | auth | — | At least 32 characters; signs access JWTs |
| `AUTH_FRONTEND_URL` | no | `http://localhost:3000` | Redirect after successful sign-in |
| `AUTH_COOKIE_SAME_SITE` | no | `lax` | Refresh-cookie SameSite policy (`lax`, `strict`, or `none`) |
| `GITHUB_API_URL` | no | `https://api.github.com` | GitHub API base URL |
| `CORS_ORIGIN` | no | `http://localhost:3000` | Comma-separated allowed browser origins |
| `GITHUB_REQUEST_TIMEOUT_MS` | no | `15000` | GitHub request timeout |
| `MAX_TREE_NODES` | no | `20000` | Maximum persisted tree entries per analysis |
| `MAX_FILE_CONTENT_BYTES` | no | `262144` | Maximum lazily cached file size (256 KiB) |
| `MAX_MANIFEST_BYTES` | no | `131072` | Maximum manifest file size read during detection |

Example:

```
DATABASE_URL=postgresql://user:<password>@localhost:5432/repo_detective?schema=public
```

For GitHub sign-in, create an OAuth App with the callback URL above and set
`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and a high-entropy
`JWT_ACCESS_SECRET`. The raw refresh token is only stored in an HttpOnly cookie;
the database stores its SHA-256 hash. In production, refresh cookies use
`Secure`; set `AUTH_COOKIE_SAME_SITE=none` when the frontend and API are on
different sites, and serve both over HTTPS.

### Local database setup

The schema was applied to a `repo_detective` database owned by the `user` role.
To recreate that setup locally (run as a PostgreSQL superuser; choose your own
password and put the same value in `DATABASE_URL`):

```sql
CREATE ROLE "user" LOGIN PASSWORD '<password>';
CREATE DATABASE repo_detective OWNER "user";
ALTER ROLE "user" CREATEDB; -- required by `prisma migrate dev` shadow database
GRANT ALL PRIVILEGES ON DATABASE repo_detective TO "user";
```

`CREATEDB` is only needed for `prisma migrate dev`; `prisma migrate deploy` does
not require a shadow database.

## Commands

```bash
cd server

npm install
npm run prisma:generate     # generate client into generated/prisma
npm run prisma:migrate      # prisma migrate dev
npm run dev                 # tsx watch src/server.ts
npm run typecheck
npm run build
npm start                   # node dist/src/server.js
npm run prisma:studio
```

Prisma 7 notes:

- `datasource.url` lives in `prisma.config.ts`, not in `schema.prisma`.
- The runtime uses the `PrismaPg` driver adapter.
- The generated client is emitted to `server/generated/prisma`.

## Response format

Success:

```json
{ "success": true, "data": {}, "meta": {} }
```

Error:

```json
{
  "success": false,
  "error": {
    "code": "MACHINE_READABLE_CODE",
    "message": "Human readable message",
    "details": []
  }
}
```

`details` is omitted unless useful (validation issues or file metadata for a
rejected binary/oversized content request). Stack traces and credentials are
never returned.

## Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Liveness + database connectivity |
| GET | `/api/auth/github` | Start GitHub OAuth sign-in |
| GET | `/api/auth/github/callback` | Complete OAuth, set refresh cookie, redirect to frontend |
| POST | `/api/auth/refresh` | Rotate refresh cookie and return a short-lived access JWT |
| POST | `/api/auth/logout` | Revoke refresh session and clear cookie |
| GET | `/api/auth/me` | Return the current user; requires a Bearer access JWT |
| POST | `/api/repositories/import` | Import a public GitHub repository |
| GET | `/api/repositories` | List imported repositories (paginated) |
| GET | `/api/repositories/:id` | Repository overview |
| GET | `/api/repositories/:id/tree` | Nested folder/file tree |
| GET | `/api/repositories/:id/files` | List file/directory metadata (paginated) |
| GET | `/api/repositories/:id/files/content` | Get file content by path |
| GET | `/api/repositories/:id/analyses` | Analysis history (paginated) |
| GET | `/api/repositories/:id/analyses/latest` | Latest completed analysis |

### GET /api/health

```json
{
  "success": true,
  "data": {
    "status": "ok",
    "database": "connected",
    "uptimeSeconds": 12,
    "timestamp": "2026-12-08T16:00:00.000Z"
  }
}
```

Returns `503 DATABASE_UNAVAILABLE` when the API process is alive but PostgreSQL
cannot be reached.

### GitHub authentication

1. Navigate the browser to `GET /api/auth/github`.
2. The API sets a short-lived HttpOnly OAuth state cookie and redirects to
   GitHub. The callback validates and consumes that state.
3. The callback upserts the GitHub user, creates a refresh session, stores its
   hash in PostgreSQL, sets the raw refresh token as an HttpOnly cookie, and
   redirects to `AUTH_FRONTEND_URL`.
4. The frontend calls `POST /api/auth/refresh` with credentials included to
   receive a 15-minute JWT access token. The refresh token is rotated on every
   successful refresh.
5. Send the access token as `Authorization: Bearer <token>` to
   `GET /api/auth/me` and other routes protected with the exported auth
   middleware. `POST /api/auth/logout` revokes the refresh session.

The refresh and logout endpoints require an allowed `Origin`. CORS allows
credentials only for the configured `CORS_ORIGIN` allowlist. Repository
endpoints remain unauthenticated until frontend token handling and per-user
repository authorization are integrated.

### POST /api/repositories/import

Request:

```json
{ "url": "https://github.com/expressjs/express" }
```

- Accepts `https://github.com/owner/repo`, optional trailing slash and `.git`.
- Rejects non-GitHub hosts, deep links, credentials and malformed owner/repo names.
- Validates against the GitHub REST API before writing anything.
- Reuses an existing repository row (deduplicated by GitHub id / full name) and
  creates a **new** `RepositoryAnalysis` each time.
- Fetches the recursive Git tree and persists filtered metadata in batches.
- Reads only a small fixed set of manifests (`package.json`, `requirements.txt`,
  `pyproject.toml`, `pom.xml`, `build.gradle`, `Cargo.toml`, `go.mod`,
  `Dockerfile`, `tsconfig.json`) for deterministic detection.
- File contents are **not** downloaded during import; they are fetched lazily
  and cached by the content endpoint when safe.

Success `201`:

```json
{
  "success": true,
  "data": {
    "repository": { "id": "uuid", "fullName": "expressjs/express", "status": "COMPLETED" },
    "analysis": { "id": "uuid", "status": "COMPLETED", "techStack": [] },
    "tree": { "files": 215, "directories": 68, "excluded": 0, "submodules": 0, "truncated": false },
    "reusedRepository": false
  }
}
```

Common failures:

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` / `INVALID_GITHUB_URL` | Malformed request or URL |
| 404 | `GITHUB_REPOSITORY_NOT_FOUND` | Repository missing/renamed/private |
| 409 | `IMPORT_IN_PROGRESS` | Same repository already being imported by this process |
| 422 | `PRIVATE_REPOSITORY_UNSUPPORTED` | Authenticated request found a private/internal repo |
| 422 | `REPOSITORY_EMPTY` | No commits on the default branch |
| 429 | `GITHUB_RATE_LIMITED` | GitHub rate limit hit; message includes reset guidance |
| 502/504 | `GITHUB_UNAVAILABLE` / `GITHUB_TIMEOUT` | Upstream/network failure |

### GET /api/repositories

Query: `page` (default 1), `limit` (default 50, max 200),
`search` (full name/description/language). Returns repositories with their
newest analysis summary and pagination metadata.

### GET /api/repositories/:id

Returns overview data:

- `name`, `owner`, `fullName`, `description`, `url`
- `primaryLanguage`, `defaultBranch`, `visibility`
- `stars`, `forks`, `fileCount`
- `status`, `latestAnalysisStatus`
- `technologies`, `languages`, `frameworkInfo` from the latest completed analysis
- `latestAnalysis`, `latestCompletedAnalysis`, `analysisCount`

### GET /api/repositories/:id/tree

Query:

- `analysisId` (optional UUID; defaults to latest completed analysis)
- `maxDepth` (optional, 1–50; prunes children below that depth)

Returns a nested tree with directories first. Directories carry
`type: "DIRECTORY"`; files include `size`, `extension`, `language`, `isBinary`.
File contents are never included.

### GET /api/repositories/:id/files

Query:

- `analysisId` (optional)
- `type` = `FILE` | `DIRECTORY`
- `extension` (e.g. `ts`, `.ts` accepted)
- `language` (case-insensitive)
- `search` (filename contains)
- `directory` (path prefix, e.g. `src/components`)
- `page` / `limit`

Only metadata is returned; content is omitted for performance and safety.

### GET /api/repositories/:id/files/content

Query:

- `path` (required, repository-relative POSIX path)
- `analysisId` (optional)

Behavior:

- Path traversal, absolute paths, backslashes, encoded separators and invalid
  segments are rejected with `400 INVALID_FILE_PATH`.
- The path must match a `RepositoryFile` row in the selected analysis.
- Stored content is returned directly (`source: "database"`).
- Missing content is fetched from GitHub within `MAX_FILE_CONTENT_BYTES` and
  cached on success (`source: "github"`).
- Binary files return `422 BINARY_FILE_CONTENT` with metadata and no content.
- Oversized files return `422 FILE_CONTENT_TOO_LARGE`.
- Missing paths return `404 FILE_NOT_FOUND`.

### GET /api/repositories/:id/analyses

Query: `status` (optional), `page`, `limit`. Returns history newest-first with
file counts and detection results.

### GET /api/repositories/:id/analyses/latest

Returns the most recent `COMPLETED` analysis (ordered by `analyzedAt`, then
`createdAt`). Returns `404 NO_COMPLETED_ANALYSIS` when none exists.

## Data model

### User (`users`)

GitHub identity fields (`githubId`, `login`, `name`, `email`, `avatarUrl`).
`githubId` is unique so repeated OAuth sign-ins update the same account.

### RefreshSession (`refresh_sessions`)

Stores one hashed, rotating refresh token per active session, its expiry, and
optional revocation time. Sessions are cascade-deleted with their user.

### Repository (`repositories`)

One row per GitHub repository. Unique `githubId` and `fullName`; indexes on
`status`, `primaryLanguage` and `updatedAt`. `status` mirrors the newest
analysis lifecycle.

### RepositoryAnalysis (`repository_analyses`)

Many analyses per repository (history preserved). Fields include status,
summary, `techStack`, `languages`, `frameworkInfo`, file/directory totals,
`analyzedAt` and `errorMessage`. Indexed by
`(repositoryId, status, analyzedAt)` to serve the latest-completed query
efficiently. Cascade-deleted with its repository.

### RepositoryFile (`repository_files`)

File and directory metadata for one analysis. `@@unique([analysisId, path])`
prevents duplicate paths per run while allowing the same path in older runs.
Indexed by `(analysisId, type)`, `(analysisId, extension)` and `path`.
Cascade-deleted with its analysis.

Only relative POSIX paths are stored. Binary content is never stored; binary
files keep metadata with `isBinary = true`. Environment/secret files are not
stored at all. `content` is populated lazily for eligible text files.

## Import filtering

Directories excluded at any depth: `node_modules`, `.git`, `.hg`, `.svn`,
build outputs (`dist`, `build`, `out`, `target`, `.next`, `.nuxt`, `.output`,
`.svelte-kit`, `.angular`), caches (`coverage`, `.cache`, `.turbo`,
`.parcel-cache`, `.nyc_output`), environments (`venv`, `.venv`,
`__pycache__`, `.pytest_cache`, `.mypy_cache`), IDE folders, `vendor`,
`bower_components`, `Pods`, `Carthage`, `DerivedData`, `tmp`/`temp`.

Secret-like files are skipped entirely: `.env*`, `.npmrc`, `.pypirc`,
`.netrc`, `.git-credentials`, `id_rsa`/`id_ed25519` and similar,
`*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`, `*.keystore`, secret/credential
JSON/YAML/TOML files, Terraform state, Cloud/Kube credential paths.

Binary extensions (images, archives, binaries, media, fonts, model files, etc.)
keep metadata and are marked `isBinary`. Downloaded bytes are also checked for
NUL/control-byte ratios and invalid UTF-8 before caching.

## Technology detection

Deterministic (`detectorVersion: "deterministic-v1"`), no LLM. Detection uses:

- File/directory names (config files, lockfiles, CI, Docker, IaC, etc.)
- Parsed manifests: npm dependencies/devDependencies/package name/workspaces,
  Python requirements/pyproject, Go modules, Cargo crates, JVM manifests,
  Dockerfile `FROM` images

Languages are derived separately from the actual repository file extensions via
`detectLanguage()` and aggregated by `buildLanguageStats()`. Each entry contains
`language`, `files`, `bytes` and `percentage`. Only languages found in the
repository are returned; there is no predefined language list.

Tech stack entries contain `name`, `category` and `evidence` (the filenames or
manifests that triggered detection). Tech stack categories cover frameworks,
runtimes, databases, ORMs, libraries, tooling, testing, styling, cloud,
containerization and CI. Language entries are intentionally kept out of the tech
stack and appear only in `languages`.

Results are stored as `techStack`, `languages` and `frameworkInfo` JSON on the
analysis. The service boundary is isolated so an AI explanation layer can be
added later without changing persistence.

## Security and performance

- Strict GitHub URL parsing and canonicalization.
- GitHub calls isolated in `github.service.ts`; token never hardcoded.
- Rate-limit detection via `x-ratelimit-remaining` / `retry-after`; manifest
  reads stop after the first rate-limit error.
- Recursive trees are capped by `MAX_TREE_NODES`; GitHub `truncated` responses
  are accepted and recorded in `frameworkInfo.treeTruncated` and the summary.
- File content size limits enforced both via metadata and response length.
- No repository code is executed; all content is treated as untrusted.
- Parameterized Prisma queries only.
- CORS allowlist for the Next.js frontend, Helmet headers, API rate limiting.
- Centralized error middleware hides internal details and maps Prisma errors.
- Graceful shutdown closes the HTTP server and disconnects Prisma.

## Known limitations

- Repository endpoints are not yet user-scoped or protected; frontend
  authentication and authorization integration is still required.
- JSON body limit is 100 KiB; file content responses are limited to 256 KiB.
- Imports run synchronously in the request; very large repositories can take
  time. A job queue is intentionally out of scope (no Redis/BullMQ).
- GitHub may truncate trees for very large repositories; only the returned
  subset is persisted.
- Manifest-based detection only reads root-level manifests, not monorepo
  package manifests.
- Content is fetched from the repository's current default branch, not a pinned
  commit, so a cached file could differ from a historical analysis after new
  commits.
- Import locking is per server process. Multiple API instances can race;
  database uniqueness prevents duplicate repositories, but not duplicate
  concurrent analyses.
- Private/internal repositories are explicitly unsupported.
- Analysis is metadata + deterministic heuristics only; no AI/LLM.
