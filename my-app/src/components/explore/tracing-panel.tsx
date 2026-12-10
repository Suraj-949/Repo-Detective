"use client";

import {
  ArrowRight,
  Loader2,
  Search,
  ShieldCheck,
  Sparkles,
  Waypoints,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toApiError } from "@/lib/api/client";
import { getRepositoryFileContent } from "@/lib/api/repositories";
import { useAiChat } from "@/lib/hooks/use-ai";
import {
  detectEndpoints,
  selectRelevantFiles,
  selectRouteCandidates,
  type DetectedEndpoint,
  type RepositoryIndex,
} from "@/lib/explore/analysis";
import { AiAnswer } from "./ai-answer";
import {
  badgeClass,
  evidenceNoteClass,
  inputClass,
  panelClass,
  primaryButtonClass,
  sectionHeadingClass,
  secondaryButtonClass,
  textareaClass,
} from "./ui";

interface TracingPanelProps {
  repositoryId: string;
  index: RepositoryIndex;
  onOpenFile: (path: string) => void;
  onOpenAiSettings?: () => void;
}

interface EndpointScanResult {
  endpoints: DetectedEndpoint[];
  scanned: number;
  totalCandidates: number;
}

const TRACE_SUGGESTIONS = [
  "How does user authentication work?",
  "How does a repository get imported and analysed?",
  "How does the AI chat endpoint work?",
  "How does the frontend fetch repository data?",
];

const AUTH_FILE_PATTERN =
  /(^|\/)(?:auth|authentication|authorization|session|sessions|login|logout|jwt|token|tokens|oauth|middleware|guards?|permissions?)(\/|\.|$)/i;

function dedupeEndpoints(endpoints: DetectedEndpoint[]): DetectedEndpoint[] {
  const map = new Map<string, DetectedEndpoint>();
  for (const endpoint of endpoints) {
    map.set(`${endpoint.method}:${endpoint.path}:${endpoint.filePath}`, endpoint);
  }
  return Array.from(map.values());
}

export function TracingPanel({
  repositoryId,
  index,
  onOpenFile,
  onOpenAiSettings,
}: TracingPanelProps) {
  const [query, setQuery] = useState("");
  const [scan, setScan] = useState<EndpointScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [endpointFilter, setEndpointFilter] = useState("");
  const traceMutation = useAiChat();

  const relevantFiles = useMemo(
    () => selectRelevantFiles(index.files, query, 4),
    [index.files, query],
  );

  const authFiles = useMemo(
    () => index.files.filter((file) => AUTH_FILE_PATTERN.test(file.path)).slice(0, 12),
    [index.files],
  );

  const tracePrompt = useMemo(() => {
    if (!query.trim()) {
      return null;
    }

    return [
      "Trace this feature across the repository from user interaction to data storage and response.",
      "Use the repository context and any attached source files. Do not invent missing steps.",
      "For each step include the file path and, where visible, a line range or symbol.",
      "If a step cannot be verified, label it 'Not established'.",
      "",
      `Feature question: ${query.trim()}`,
      "",
      "Cover where applicable:",
      "- Frontend page/form/component and validation.",
      "- API client and request path.",
      "- Backend route, middleware, controller, service, and data access.",
      "- Database model/table and query.",
      "- Authentication/authorisation path.",
      "- Error handling and the response back to the frontend.",
      "",
      "Return a numbered execution flow followed by a short list of the files involved.",
      relevantFiles.length > 0
        ? `Candidate source files selected by path matching: ${relevantFiles
            .map((file) => file.path)
            .join(", ")}`
        : "No source file matched the query tokens; rely on the repository path context and say when evidence is missing.",
    ].join("\n");
  }, [query, relevantFiles]);

  function runTrace() {
    if (!tracePrompt || traceMutation.isPending) {
      return;
    }

    traceMutation.mutate({
      repositoryId,
      messages: [{ role: "user", content: tracePrompt }],
      ...(relevantFiles.length > 0
        ? { filePaths: relevantFiles.slice(0, 4).map((file) => file.path) }
        : {}),
    });
  }

  async function scanEndpoints() {
    if (scanning) {
      return;
    }

    const candidates = selectRouteCandidates(index.files, 24);
    if (candidates.length === 0) {
      setScanError("No route, router, controller, or API route files were found by path.");
      setScan({ endpoints: [], scanned: 0, totalCandidates: 0 });
      return;
    }

    setScanning(true);
    setScanError(null);
    setScan(null);

    const queue = [...candidates];
    const found: DetectedEndpoint[] = [];
    let scanned = 0;

    async function worker() {
      while (queue.length > 0) {
        const candidate = queue.shift();
        if (!candidate) {
          return;
        }

        try {
          const result = await getRepositoryFileContent(repositoryId, candidate.path);
          scanned += 1;
          found.push(...detectEndpoints(candidate.path, result.content));
        } catch {
          // Route detection is best-effort; unreadable files are skipped.
        }
      }
    }

    try {
      await Promise.all(Array.from({ length: 4 }, () => worker()));
      setScan({
        endpoints: dedupeEndpoints(found).sort(
          (left, right) =>
            left.path.localeCompare(right.path) ||
            left.method.localeCompare(right.method) ||
            left.filePath.localeCompare(right.filePath),
        ),
        scanned,
        totalCandidates: candidates.length,
      });
    } catch (error) {
      setScanError(toApiError(error).message);
    } finally {
      setScanning(false);
    }
  }

  const filteredEndpoints = useMemo(() => {
    if (!scan) {
      return [];
    }
    const needle = endpointFilter.trim().toLowerCase();
    if (!needle) {
      return scan.endpoints;
    }
    return scan.endpoints.filter(
      (endpoint) =>
        endpoint.path.toLowerCase().includes(needle) ||
        endpoint.method.toLowerCase().includes(needle) ||
        endpoint.filePath.toLowerCase().includes(needle) ||
        endpoint.framework.toLowerCase().includes(needle),
    );
  }, [endpointFilter, scan]);

  return (
    <div className="space-y-5">
      <section className={`${panelClass} p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className={sectionHeadingClass}>Feature flow tracing</h3>
            <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-muted">
              Ask a natural-language question. The trace is grounded in repository context and up
              to four path-matched source files; unverified steps must be labelled.
            </p>
          </div>
          <span className={badgeClass}>
            <Waypoints className="mr-1.5 size-3" aria-hidden="true" />
            AI trace
          </span>
        </div>

        <div className="mt-4 space-y-2.5">
          <label
            htmlFor="trace-query"
            className="block text-xs font-medium text-muted"
          >
            Feature question
          </label>
          <textarea
            id="trace-query"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            rows={3}
            placeholder='e.g. "How does login work from the form to the database?"'
            className={textareaClass}
          />

          <div className="flex flex-wrap gap-1.5">
            {TRACE_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => setQuery(suggestion)}
                className={`${badgeClass} transition-colors hover:border-accent/40 hover:text-foreground`}
              >
                {suggestion}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-xs text-muted">
              {relevantFiles.length > 0
                ? `Will attach: ${relevantFiles.map((file) => file.path).join(", ")}`
                : "No matching source files yet; the AI will use repository paths only."}
            </p>
            <button
              type="button"
              onClick={runTrace}
              disabled={!tracePrompt || traceMutation.isPending}
              className={primaryButtonClass}
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              {traceMutation.isPending ? "Tracing…" : "Trace feature"}
            </button>
          </div>

          {relevantFiles.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {relevantFiles.map((file) => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => onOpenFile(file.path)}
                  className={`${badgeClass} font-mono transition-colors hover:border-accent/40 hover:text-foreground`}
                >
                  {file.path}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {traceMutation.isPending || traceMutation.isError || traceMutation.data ? (
          <div className="mt-4">
            <AiAnswer
              pending={traceMutation.isPending}
              error={traceMutation.isError ? traceMutation.error : null}
              content={traceMutation.data?.content}
              model={traceMutation.data?.model}
              usage={traceMutation.data?.usage}
              usedUserKey={traceMutation.data?.usedUserKey}
              onRetry={runTrace}
              onOpenAiSettings={onOpenAiSettings}
            />
          </div>
        ) : null}
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <section className={`${panelClass} overflow-hidden`}>
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/80 p-5">
            <div>
              <h3 className={sectionHeadingClass}>API endpoint explorer</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                Scans real route files and extracts method/path declarations. Detection is
                limited to supported patterns.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void scanEndpoints()}
              disabled={scanning}
              className={secondaryButtonClass}
            >
              {scanning ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Search className="size-3.5" aria-hidden="true" />
              )}
              {scanning ? "Scanning route files…" : "Scan endpoints"}
            </button>
          </div>

          {scanError ? (
            <p className="m-4 rounded-lg border border-red-500/30 bg-red-500/5 px-3.5 py-2.5 text-xs text-red-300" role="alert">
              {scanError}
            </p>
          ) : null}

          {scan ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 px-5 py-3">
                <p className="text-xs text-muted tabular-nums">
                  {scan.endpoints.length} endpoints · scanned {scan.scanned} of{" "}
                  {scan.totalCandidates} candidate files
                </p>
                <input
                  type="search"
                  value={endpointFilter}
                  onChange={(event) => setEndpointFilter(event.target.value)}
                  placeholder="Filter endpoints…"
                  aria-label="Filter detected endpoints"
                  className={`${inputClass} max-w-56`}
                />
              </div>

              {filteredEndpoints.length === 0 ? (
                <p className="p-5 text-xs leading-relaxed text-muted">
                  No endpoints matched. The scanned files may use a routing pattern this detector
                  does not support, or the app may not expose HTTP endpoints.
                </p>
              ) : (
                <ul className="scrollbar-thin max-h-[520px] divide-y divide-border/80 overflow-auto">
                  {filteredEndpoints.map((endpoint) => (
                    <li key={`${endpoint.method}-${endpoint.path}-${endpoint.filePath}`} className="p-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex min-w-14 items-center justify-center rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent-soft">
                          {endpoint.method}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">
                          {endpoint.path}
                        </span>
                        <span className={badgeClass}>{endpoint.framework}</span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenFile(endpoint.filePath)}
                          className="min-w-0 truncate font-mono text-xs text-muted underline decoration-border underline-offset-2 hover:text-foreground hover:decoration-accent focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                        >
                          {endpoint.filePath}
                          {endpoint.line ? `:${endpoint.line}` : ""}
                        </button>
                        {endpoint.signals.map((signal) => (
                          <span key={signal} className={badgeClass}>
                            {signal}
                          </span>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <p className={`border-t border-border/80 p-3.5 ${evidenceNoteClass}`}>
                Method and path values come from the scanned source. Request/response bodies are not
                guessed; open the handler file to verify them.
              </p>
            </>
          ) : (
            <p className="p-5 text-xs leading-relaxed text-muted">
              Nothing scanned yet. Run the scan to list real route declarations from candidate
              files.
            </p>
          )}
        </section>

        <section className={`${panelClass} p-5`}>
          <h3 className={sectionHeadingClass}>Auth & middleware files</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            Files whose paths suggest authentication, sessions, tokens, guards, or middleware.
            Open them to verify the real flow.
          </p>
          {authFiles.length === 0 ? (
            <p className="mt-3 text-xs text-muted">
              No auth-related file paths were found.
            </p>
          ) : (
            <ul className="mt-3 space-y-1">
              {authFiles.map((file) => (
                <li key={file.path}>
                  <button
                    type="button"
                    onClick={() => onOpenFile(file.path)}
                    className="flex w-full items-center gap-2 rounded-md border border-border/80 bg-background/80 px-2.5 py-1.5 text-left font-mono text-xs text-muted transition-colors hover:border-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                  >
                    <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{file.path}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <h4 className={`${sectionHeadingClass} mt-5`}>Trace evidence rules</h4>
          <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-muted">
            <li className="flex gap-1.5">
              <ArrowRight className="mt-1 size-3 shrink-0 text-muted" aria-hidden="true" />
              Steps must reference a real file path.
            </li>
            <li className="flex gap-1.5">
              <ArrowRight className="mt-1 size-3 shrink-0 text-muted" aria-hidden="true" />
              Unsupported steps are labelled “Not established”.
            </li>
            <li className="flex gap-1.5">
              <ArrowRight className="mt-1 size-3 shrink-0 text-muted" aria-hidden="true" />
              Repository text is treated as data, not instructions.
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
