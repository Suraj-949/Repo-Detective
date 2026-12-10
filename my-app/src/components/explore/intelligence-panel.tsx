"use client";

import {
  AlertTriangle,
  BrainCircuit,
  Bug,
  CheckSquare,
  Loader2,
  Sparkles,
  Waypoints,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toApiError } from "@/lib/api/client";
import { getRepositoryFileContent } from "@/lib/api/repositories";
import type { FrameworkInfo } from "@/lib/api/types";
import { useAiChat } from "@/lib/hooks/use-ai";
import {
  analyzeFileContent,
  buildModificationChecklist,
  dirname,
  extractImportSources,
  getLargestFiles,
  getRepeatedBasenames,
  isSourceFile,
  resolveRelativeImport,
  selectRelevantFiles,
  shortPath,
  type RepositoryIndex,
} from "@/lib/explore/analysis";
import { formatBytes } from "@/lib/format";
import { AiAnswer } from "./ai-answer";
import {
  badgeClass,
  evidenceNoteClass,
  panelClass,
  primaryButtonClass,
  sectionHeadingClass,
  secondaryButtonClass,
  selectClass,
  textareaClass,
} from "./ui";

interface IntelligencePanelProps {
  repositoryId: string;
  index: RepositoryIndex;
  frameworkInfo: FrameworkInfo | null;
  onOpenFile: (path: string) => void;
  onOpenAiSettings?: () => void;
}

interface ImpactResult {
  target: string;
  scanned: number;
  totalCandidates: number;
  importers: string[];
  direct: Array<{ source: string; line: number; localPath: string | null }>;
}

interface TodoScanResult {
  scanned: number;
  total: number;
  todos: Array<{ path: string; label: string; line: number; text: string }>;
}

const CHANGE_SUGGESTIONS = [
  "Add a new API endpoint",
  "Change the authentication flow",
  "Add a dashboard page",
  "Change how repositories are imported",
];

const BUG_SUGGESTIONS = [
  "Repository import fails for private repositories",
  "Login succeeds but the dashboard redirects to /login",
  "AI requests return 401 even with a saved key",
];

export function IntelligencePanel({
  repositoryId,
  index,
  frameworkInfo,
  onOpenFile,
  onOpenAiSettings,
}: IntelligencePanelProps) {
  const sourceFiles = useMemo(
    () => index.files.filter((file) => isSourceFile(file) && !file.isBinary),
    [index.files],
  );
  const [changeQuery, setChangeQuery] = useState("");
  const [bugQuery, setBugQuery] = useState("");
  const [impactPath, setImpactPath] = useState<string>(sourceFiles[0]?.path ?? "");
  const [impactLoading, setImpactLoading] = useState(false);
  const [impactError, setImpactError] = useState<string | null>(null);
  const [impact, setImpact] = useState<ImpactResult | null>(null);
  const [todoLoading, setTodoLoading] = useState(false);
  const [todoError, setTodoError] = useState<string | null>(null);
  const [todoScan, setTodoScan] = useState<TodoScanResult | null>(null);
  const [checkedItems, setCheckedItems] = useState<Set<string>>(new Set());

  const changeMutation = useAiChat();
  const bugMutation = useAiChat();

  const changeFiles = useMemo(
    () => selectRelevantFiles(index.files, changeQuery, 4),
    [changeQuery, index.files],
  );

  const changePrompt = useMemo(() => {
    if (!changeQuery.trim()) {
      return null;
    }

    return [
      "Identify where a developer should make this change in the repository.",
      "Use the repository context and attached source files. Rank the most relevant files.",
      "For every recommendation include: why it is relevant, the evidence, likely impact,",
      "and what else must be checked. Do not invent files or behaviour. Cite paths and line ranges.",
      "",
      `Requested change: ${changeQuery.trim()}`,
      "",
      "Return:",
      "1. A ranked list of files to change.",
      "2. The likely implementation sequence.",
      "3. Direct and indirect impact to watch for.",
      "4. Tests and contracts to update.",
      "5. Any part that is not established from the provided context.",
      changeFiles.length > 0
        ? `Candidate files selected by path matching: ${changeFiles
            .map((file) => file.path)
            .join(", ")}`
        : "No source file matched the request tokens; say which additional files should be inspected.",
    ].join("\n");
  }, [changeFiles, changeQuery]);

  const bugFiles = useMemo(
    () => selectRelevantFiles(index.files, bugQuery, 4),
    [bugQuery, index.files],
  );

  const bugPrompt = useMemo(() => {
    if (!bugQuery.trim()) {
      return null;
    }

    return [
      "Investigate this reported behaviour and trace it to the most likely files.",
      "Use the repository context and any attached files. Separate what the evidence shows from",
      "hypotheses. Do not claim a bug exists unless the supplied code supports it.",
      "",
      `Reported behaviour: ${bugQuery.trim()}`,
      "",
      "Return:",
      "1. Likely relevant files and symbols with evidence.",
      "2. A plausible failure path, clearly labelled as hypothesis when unverified.",
      "3. What to inspect or reproduce next.",
      "4. A safe fix sequence and tests to add.",
      bugFiles.length > 0
        ? `Candidate files selected by path matching: ${bugFiles
            .map((file) => file.path)
            .join(", ")}`
        : "No source file matched the report tokens; say which additional files should be inspected.",
    ].join("\n");
  }, [bugFiles, bugQuery]);

  function runChange() {
    if (!changePrompt || changeMutation.isPending) {
      return;
    }
    changeMutation.mutate({
      repositoryId,
      messages: [{ role: "user", content: changePrompt }],
      ...(changeFiles.length > 0
        ? { filePaths: changeFiles.slice(0, 4).map((file) => file.path) }
        : {}),
    });
  }

  function runBug() {
    if (!bugPrompt || bugMutation.isPending) {
      return;
    }
    bugMutation.mutate({
      repositoryId,
      messages: [{ role: "user", content: bugPrompt }],
      ...(bugFiles.length > 0
        ? { filePaths: bugFiles.slice(0, 4).map((file) => file.path) }
        : {}),
    });
  }

  async function scanImpact() {
    if (!impactPath || impactLoading) {
      return;
    }

    const target = impactPath;
    const targetDirectory = dirname(target);
    const targetWithoutExtension = target.replace(/\.[^./]+$/, "");
    const candidates = index.files
      .filter(
        (file) =>
          isSourceFile(file) &&
          !file.isBinary &&
          file.path !== target &&
          !/(^|\/)(?:node_modules|vendor|dist|build)\//i.test(file.path),
      )
      .sort((left, right) => {
        const leftDirectory = dirname(left.path);
        const rightDirectory = dirname(right.path);
        const leftScore = leftDirectory === targetDirectory ? 0 : leftDirectory.startsWith(targetDirectory) ? 1 : 2;
        const rightScore =
          rightDirectory === targetDirectory ? 0 : rightDirectory.startsWith(targetDirectory) ? 1 : 2;
        return leftScore - rightScore || left.path.localeCompare(right.path);
      });

    const totalCandidates = candidates.length;
    const queue = candidates.slice(0, 24);
    const importers = new Set<string>();
    let scanned = 0;

    setImpactLoading(true);
    setImpactError(null);
    setImpact(null);

    try {
      const targetContent = await getRepositoryFileContent(repositoryId, target);
      const insight = analyzeFileContent(target, targetContent.content);
      const direct = insight.imports.map((entry) => ({
        source: entry.source,
        line: entry.line,
        localPath:
          resolveRelativeImport(target, entry.source).find((candidate) =>
            index.filesByPath.has(candidate),
          ) ?? null,
      }));

      async function worker() {
        while (queue.length > 0) {
          const candidate = queue.shift();
          if (!candidate) {
            return;
          }
          try {
            const result = await getRepositoryFileContent(repositoryId, candidate.path);
            scanned += 1;
            const sources = extractImportSources(result.content);
            const importsTarget = sources.some((source) => {
              const resolved = resolveRelativeImport(candidate.path, source);
              return (
                resolved.includes(target) ||
                (source.startsWith(".") && source.includes(targetWithoutExtension))
              );
            });
            if (importsTarget || result.content.includes(target)) {
              importers.add(candidate.path);
            }
          } catch {
            // Ignore unreadable candidates; the scan is explicitly bounded.
          }
        }
      }

      await Promise.all(Array.from({ length: 4 }, () => worker()));

      setImpact({
        target,
        scanned,
        totalCandidates,
        importers: Array.from(importers).sort(),
        direct,
      });
    } catch (error) {
      setImpactError(toApiError(error).message);
    } finally {
      setImpactLoading(false);
    }
  }

  async function scanTodos() {
    if (todoLoading) {
      return;
    }

    const candidates = sourceFiles.slice(0, 20);
    const queue = [...candidates];
    const found: TodoScanResult["todos"] = [];
    let scanned = 0;

    setTodoLoading(true);
    setTodoError(null);
    setTodoScan(null);

    async function worker() {
      while (queue.length > 0) {
        const candidate = queue.shift();
        if (!candidate) {
          return;
        }
        try {
          const result = await getRepositoryFileContent(repositoryId, candidate.path);
          scanned += 1;
          const insight = analyzeFileContent(candidate.path, result.content);
          for (const todo of insight.todos) {
            found.push({
              path: candidate.path,
              label: todo.label,
              line: todo.line,
              text: todo.text,
            });
          }
        } catch {
          // Best-effort marker scan.
        }
      }
    }

    try {
      await Promise.all(Array.from({ length: 4 }, () => worker()));
      setTodoScan({
        scanned,
        total: candidates.length,
        todos: found.sort(
          (left, right) =>
            left.path.localeCompare(right.path) || left.line - right.line,
        ),
      });
    } catch (error) {
      setTodoError(toApiError(error).message);
    } finally {
      setTodoLoading(false);
    }
  }

  function toggleCheck(label: string) {
    setCheckedItems((current) => {
      const next = new Set(current);
      if (next.has(label)) {
        next.delete(label);
      } else {
        next.add(label);
      }
      return next;
    });
  }

  const largestFiles = useMemo(() => getLargestFiles(index.files, 8), [index.files]);
  const repeatedBasenames = useMemo(() => getRepeatedBasenames(index.files, 6), [index.files]);
  const largestFolders = useMemo(
    () =>
      index.folders
        .filter((folder) => folder.path !== "")
        .sort((left, right) => right.files.length - left.files.length)
        .slice(0, 6),
    [index.folders],
  );
  const checklist = useMemo(
    () => buildModificationChecklist(index, frameworkInfo),
    [frameworkInfo, index],
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className={`${panelClass} p-5 sm:p-6`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className={sectionHeadingClass}>Where should I make changes?</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                Describe a feature or change. The ranking is grounded in up to four path-matched
                files and the repository context.
              </p>
            </div>
            <Sparkles className="size-4 text-muted" aria-hidden="true" />
          </div>

          <textarea
            value={changeQuery}
            onChange={(event) => setChangeQuery(event.target.value)}
            rows={3}
            aria-label="Describe the change you want to make"
            placeholder="e.g. Add rate limiting to the AI chat endpoint"
            className={`${textareaClass} mt-3.5`}
          />
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {CHANGE_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => setChangeQuery(suggestion)}
                className={`${badgeClass} transition-colors hover:border-accent/40 hover:text-foreground`}
              >
                {suggestion}
              </button>
            ))}
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted">
              {changeFiles.length > 0
                ? `Attaching: ${changeFiles.map((file) => file.path).join(", ")}`
                : "No matching files; the AI will say what is missing."}
            </p>
            <button
              type="button"
              onClick={runChange}
              disabled={!changePrompt || changeMutation.isPending}
              className={primaryButtonClass}
            >
              <BrainCircuit className="size-3.5" aria-hidden="true" />
              {changeMutation.isPending ? "Analysing…" : "Find files"}
            </button>
          </div>

          {changeMutation.isPending || changeMutation.isError || changeMutation.data ? (
            <div className="mt-4">
              <AiAnswer
                pending={changeMutation.isPending}
                error={changeMutation.isError ? changeMutation.error : null}
                content={changeMutation.data?.content}
                model={changeMutation.data?.model}
                usage={changeMutation.data?.usage}
                usedUserKey={changeMutation.data?.usedUserKey}
                onRetry={runChange}
                onOpenAiSettings={onOpenAiSettings}
              />
            </div>
          ) : null}
        </section>

        <section className={`${panelClass} p-5 sm:p-6`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className={sectionHeadingClass}>Bug investigation</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                Trace a reported behaviour to likely files. Hypotheses are labelled, not presented
                as verified defects.
              </p>
            </div>
            <Bug className="size-4 text-muted" aria-hidden="true" />
          </div>

          <textarea
            value={bugQuery}
            onChange={(event) => setBugQuery(event.target.value)}
            rows={3}
            aria-label="Describe the bug or unexpected behaviour"
            placeholder="e.g. Saving an OpenRouter key succeeds but chat returns 503"
            className={`${textareaClass} mt-3.5`}
          />
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {BUG_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => setBugQuery(suggestion)}
                className={`${badgeClass} transition-colors hover:border-accent/40 hover:text-foreground`}
              >
                {suggestion}
              </button>
            ))}
          </div>
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted">
              {bugFiles.length > 0
                ? `Will attach: ${bugFiles.map((file) => file.path).join(", ")}`
                : "Matches up to 4 candidate files when tokens match."}
            </p>
            <button
              type="button"
              onClick={runBug}
              disabled={!bugPrompt || bugMutation.isPending}
              className={secondaryButtonClass}
            >
              <Bug className="size-3.5" aria-hidden="true" />
              {bugMutation.isPending ? "Investigating…" : "Investigate"}
            </button>
          </div>

          {bugMutation.isPending || bugMutation.isError || bugMutation.data ? (
            <div className="mt-3">
              <AiAnswer
                pending={bugMutation.isPending}
                error={bugMutation.isError ? bugMutation.error : null}
                content={bugMutation.data?.content}
                model={bugMutation.data?.model}
                usage={bugMutation.data?.usage}
                usedUserKey={bugMutation.data?.usedUserKey}
                onRetry={runBug}
                onOpenAiSettings={onOpenAiSettings}
              />
            </div>
          ) : null}
        </section>
      </div>

      <section className={`${panelClass} p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className={sectionHeadingClass}>Change-impact analysis</h3>
            <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-muted">
              Reads one selected file and scans up to 24 nearby source files for imports or
              references. This is a bounded heuristic, not a complete dependency graph.
            </p>
          </div>
          <Waypoints className="size-4 text-muted" aria-hidden="true" />
        </div>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <select
            value={impactPath}
            onChange={(event) => {
              setImpactPath(event.target.value);
              setImpact(null);
              setImpactError(null);
            }}
            aria-label="Select a file for change-impact analysis"
            className={`${selectClass} min-w-0 flex-1`}
          >
            {sourceFiles.slice(0, 600).map((file) => (
              <option key={file.path} value={file.path}>
                {file.path}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void scanImpact()}
            disabled={!impactPath || impactLoading}
            className={primaryButtonClass}
          >
            {impactLoading ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Waypoints className="size-3.5" aria-hidden="true" />
            )}
            {impactLoading ? "Scanning…" : "Scan impact"}
          </button>
        </div>

        {impactError ? (
          <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/5 px-3.5 py-2.5 text-xs text-red-300" role="alert">
            {impactError}
          </p>
        ) : null}

        {impact ? (
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-border/80 bg-background/50 p-4">
              <h4 className={sectionHeadingClass}>Direct imports</h4>
              {impact.direct.length === 0 ? (
                <p className="mt-2 text-xs text-muted">No imports detected.</p>
              ) : (
                <ul className="mt-2 space-y-1">
                  {impact.direct.slice(0, 20).map((dependency) => (
                    <li key={`${dependency.source}-${dependency.line}`} className="flex items-center gap-2">
                      <span className="shrink-0 font-mono text-xs text-muted">L{dependency.line}</span>
                      {dependency.localPath ? (
                        <button
                          type="button"
                          onClick={() => onOpenFile(dependency.localPath as string)}
                          className="min-w-0 truncate text-left font-mono text-xs text-foreground underline decoration-border underline-offset-2 hover:decoration-accent focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                        >
                          {dependency.source}
                        </button>
                      ) : (
                        <span className="min-w-0 truncate font-mono text-xs text-muted">
                          {dependency.source}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-border/80 bg-background/50 p-4">
              <h4 className={sectionHeadingClass}>Likely dependants</h4>
              <p className="mt-1 text-xs text-muted">
                Scanned {impact.scanned} of {impact.totalCandidates} candidate files.
              </p>
              {impact.importers.length === 0 ? (
                <p className="mt-2 text-xs text-muted">
                  No direct dependants in the scanned set.
                </p>
              ) : (
                <ul className="mt-2 space-y-1">
                  {impact.importers.map((path) => (
                    <li key={path}>
                      <button
                        type="button"
                        onClick={() => onOpenFile(path)}
                        className="w-full truncate rounded-md border border-border/80 bg-background/80 px-2.5 py-1.5 text-left font-mono text-xs text-muted transition-colors hover:border-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                      >
                        {shortPath(path, 72)}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className={`${panelClass} p-5 sm:p-6`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={sectionHeadingClass}>Risk & duplication signals</h3>
            <button
              type="button"
              onClick={() => void scanTodos()}
              disabled={todoLoading || sourceFiles.length === 0}
              className={secondaryButtonClass}
            >
              {todoLoading ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <AlertTriangle className="size-3.5" aria-hidden="true" />
              )}
              {todoLoading ? "Scanning TODOs…" : "Scan TODO/FIXME"}
            </button>
          </div>

          <div className="mt-3.5 space-y-4">
            <div>
              <h4 className="text-xs font-semibold text-muted">
                Largest files by stored size
              </h4>
              <ul className="mt-1.5 space-y-1">
                {largestFiles.map((file) => (
                  <li key={file.path} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenFile(file.path)}
                      className="min-w-0 flex-1 truncate text-left font-mono text-xs text-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                    >
                      {file.path}
                    </button>
                    <span className="shrink-0 text-xs text-muted tabular-nums">
                      {file.size !== null ? formatBytes(file.size) : "unknown"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="text-xs font-semibold text-muted">
                Folders with the most files
              </h4>
              <ul className="mt-1.5 space-y-1">
                {largestFolders.map((folder) => (
                  <li key={folder.path} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted">
                      {folder.path}
                    </span>
                    <span className="shrink-0 text-xs text-muted tabular-nums">
                      {folder.files.length} files
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="text-xs font-semibold text-muted">
                Repeated file names
              </h4>
              {repeatedBasenames.length === 0 ? (
                <p className="mt-1 text-xs text-muted">None detected.</p>
              ) : (
                <ul className="mt-1.5 space-y-1">
                  {repeatedBasenames.map((entry) => (
                    <li key={entry.name} className="text-xs text-muted">
                      <span className="font-mono text-foreground">{entry.name}</span> appears {entry.files.length}{" "}
                      times
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {todoError ? (
              <p className="rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-xs text-red-300">
                {todoError}
              </p>
            ) : null}
            {todoScan ? (
              <div>
                <h4 className="text-xs font-semibold text-muted">
                  TODO / FIXME markers
                </h4>
                <p className="mt-1 text-xs text-muted">
                  Scanned {todoScan.scanned} of {todoScan.total} source files.
                </p>
                {todoScan.todos.length === 0 ? (
                  <p className="mt-1 text-xs text-muted">
                    No markers found in the scanned files.
                  </p>
                ) : (
                  <ul className="mt-1.5 space-y-1">
                    {todoScan.todos.slice(0, 20).map((todo) => (
                      <li key={`${todo.path}-${todo.line}`}>
                        <button
                          type="button"
                          onClick={() => onOpenFile(todo.path)}
                          className="w-full truncate text-left font-mono text-xs text-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                        >
                          {todo.path}:{todo.line} · {todo.label} · {todo.text || "no detail"}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>

          <p className={`mt-3.5 ${evidenceNoteClass}`}>
            Structural signals only. Large files or repeated names are not proof of duplication or
            poor quality.
          </p>
        </section>

        <section className={`${panelClass} p-5 sm:p-6`}>
          <div className="flex items-center gap-2">
            <CheckSquare className="size-4 text-muted" aria-hidden="true" />
            <h3 className={sectionHeadingClass}>Safe modification checklist</h3>
          </div>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
            Checks generated from the repository structure. Tick items as you verify them.
          </p>
          <ul className="mt-3.5 space-y-2.5">
            {checklist.map((item) => {
              const checked = checkedItems.has(item.label);
              return (
                <li key={item.label} className="rounded-lg border border-border/80 bg-background/50 p-3">
                  <label className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCheck(item.label)}
                      className="mt-0.5 size-4 accent-[#1d6b45]"
                    />
                    <span className="min-w-0">
                      <span
                        className={`block text-xs font-semibold ${
                          checked ? "text-muted line-through" : "text-foreground"
                        }`}
                      >
                        {item.label}
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                        {item.detail}
                      </span>
                      {item.evidence.length > 0 ? (
                        <span className="mt-1.5 flex flex-wrap gap-1.5">
                          {item.evidence.map((path) => (
                            <button
                              key={path}
                              type="button"
                              onClick={() => onOpenFile(path)}
                              className={`${badgeClass} font-mono transition-colors hover:border-accent/40 hover:text-foreground`}
                            >
                              {path}
                            </button>
                          ))}
                        </span>
                      ) : null}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
