"use client";

import {
  ArrowUpRight,
  ChevronDown,
  Code2,
  FileWarning,
  Loader2,
  Sparkles,
  Waypoints,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toApiError } from "@/lib/api/client";
import { getRepositoryFileContent } from "@/lib/api/repositories";
import type { AiChatResult } from "@/lib/api/types";
import { useAiChat, useAiSettings } from "@/lib/hooks/use-ai";
import { useRepositoryFileContent } from "@/lib/hooks/use-repositories";
import {
  analyzeFileContent,
  buildFileUrl,
  dirname,
  extractImportSources,
  findEntryPoints,
  isSourceFile,
  resolveRelativeImport,
  shortPath,
  type RepositoryIndex,
} from "@/lib/explore/analysis";
import { formatBytes } from "@/lib/format";
import { AiAnswer } from "./ai-answer";
import { FilePicker } from "./file-picker";
import {
  badgeClass,
  evidenceNoteClass,
  panelClass,
  primaryButtonClass,
  sectionHeadingClass,
  secondaryButtonClass,
  subtleButtonClass,
  textareaClass,
} from "./ui";

type ExplanationMode = "summary" | "walkthrough" | "functions" | "beginner" | "ask";

interface FileExplorerProps {
  repositoryId: string;
  repositoryFullName: string;
  defaultBranch: string | null;
  index: RepositoryIndex;
  selectedPath: string | null;
  onSelectPath: (path: string) => void;
  onOpenAiSettings?: () => void;
}

interface DependantsResult {
  target: string;
  scanned: number;
  totalCandidates: number;
  importers: string[];
}

const MODES: Array<{ id: ExplanationMode; label: string }> = [
  { id: "summary", label: "Quick summary" },
  { id: "walkthrough", label: "Full logic walkthrough" },
  { id: "functions", label: "Function deep dive" },
  { id: "beginner", label: "Beginner explanation" },
  { id: "ask", label: "Ask a question" },
];

const INITIAL_VISIBLE_LINES = 800;
const AI_SECTION_LINES = 350;
const AI_SECTION_MAX_CHARS = 7_500;

function buildSummaryPrompt(path: string, lineCount: number): string {
  return [
    "Explain this file to a developer who is new to the repository.",
    "Use the attached source file and repository context. Cite line ranges for important claims.",
    "If something is not shown in the attached code, say 'not established'.",
    "",
    `File: ${path} (${lineCount} lines)`,
    "",
    "Return a concise but complete summary covering:",
    "1. Purpose and responsibility.",
    "2. Key exports, functions, classes, or components.",
    "3. High-level execution and data flow.",
    "4. Important conditions, error handling, and side effects.",
    "5. Imports/dependencies that matter for understanding the file.",
  ].join("\n");
}

function buildWalkthroughPrompt(
  path: string,
  lineCount: number,
  functions: string[],
  sectionExcerpt?: { startLine: number; endLine: number; text: string },
): string {
  const header = [
    "Give a full logic walkthrough of the attached file, grounded in its actual source.",
    "Explain the file from top to bottom in logical sections. Include line ranges for every",
    "section and do not skip important logic. If the file is too large, explain the visible",
    "excerpt and explicitly say which parts are not attached.",
    "",
    `File: ${path} (${lineCount} lines)`,
    sectionExcerpt
      ? `Current section: lines ${sectionExcerpt.startLine}-${sectionExcerpt.endLine}`
      : "",
    functions.length > 0 ? `Detected functions: ${functions.join(", ")}` : "",
    "",
    "Cover:",
    "- Section-by-section explanation.",
    "- Function-by-function explanation with purpose, inputs, outputs, and side effects where visible.",
    "- Execution order and what calls what.",
    "- Data flow: how data enters, is validated/transformed, and leaves.",
    "- Important conditions, branches, loops, early returns, and error paths.",
    "- Imports, exports, API/database calls, and related files.",
    "- Clearly distinguish code implemented in this file from delegated dependency behaviour.",
  ]
    .filter(Boolean)
    .join("\n");

  if (!sectionExcerpt) {
    return header;
  }

  return `${header}\n\nSOURCE EXCERPT (lines ${sectionExcerpt.startLine}-${sectionExcerpt.endLine}):\n${sectionExcerpt.text}`;
}

function buildFunctionsPrompt(path: string, functions: string[], focus: string): string {
  return [
    focus
      ? `Explain the function "${focus}" in the attached file in depth.`
      : "Explain the important functions in the attached file one by one.",
    "Use only the attached source and repository context. Cite line ranges.",
    "For each function cover: purpose, inputs, outputs, side effects, error paths, and",
    "which other functions or dependencies it calls. If a function is not visible in the",
    "attached excerpt, say so instead of guessing.",
    "",
    `File: ${path}`,
    functions.length > 0 ? `Detected functions: ${functions.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function buildBeginnerPrompt(path: string): string {
  return [
    "Explain the attached file in simple language for someone who is new to this codebase.",
    "Avoid unexplained jargon; define terms when you use them. Use a short analogy if useful.",
    "Still cite line ranges and separate what the code shows from general programming advice.",
    "If the file delegates work to another module, say that clearly.",
    "",
    `File: ${path}`,
  ].join("\n");
}

function buildQuestionPrompt(path: string, question: string): string {
  return [
    `Answer this question about the attached file: ${question}`,
    "Use only the attached source file and repository context. Cite line ranges.",
    "If the attached code does not establish the answer, say 'not established' and explain",
    "what would need to be inspected next. Do not invent behaviour.",
    "",
    `File: ${path}`,
  ].join("\n");
}

function resolveLocalImport(
  importerPath: string,
  source: string,
  index: RepositoryIndex,
): string | null {
  const candidates = resolveRelativeImport(importerPath, source);
  return candidates.find((candidate) => index.filesByPath.has(candidate)) ?? null;
}

export function FileExplorer({
  repositoryId,
  repositoryFullName,
  defaultBranch,
  index,
  selectedPath,
  onSelectPath,
  onOpenAiSettings,
}: FileExplorerProps) {
  const [mode, setMode] = useState<ExplanationMode>("summary");
  const [functionName, setFunctionName] = useState("");
  const [question, setQuestion] = useState("");
  const [answers, setAnswers] = useState<Record<string, AiChatResult>>({});
  const [errors, setErrors] = useState<Record<string, unknown>>({});
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [walkthroughSection, setWalkthroughSection] = useState(0);
  const [showAllLines, setShowAllLines] = useState(false);
  const [highlightLine, setHighlightLine] = useState<number | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [dependants, setDependants] = useState<DependantsResult | null>(null);

  const contentQuery = useRepositoryFileContent(repositoryId, selectedPath);
  const settingsQuery = useAiSettings(true);
  const { mutateAsync } = useAiChat();
  const aiReady = Boolean(
    settingsQuery.data?.userKeyConfigured || settingsQuery.data?.serverKeyConfigured,
  );

  const content = contentQuery.data?.content ?? "";
  const insight = useMemo(
    () => (selectedPath && content ? analyzeFileContent(selectedPath, content) : null),
    [content, selectedPath],
  );
  const lines = useMemo(() => content.split(/\r?\n/), [content]);
  const visibleLines = showAllLines ? lines : lines.slice(0, INITIAL_VISIBLE_LINES);

  const sourceFiles = useMemo(
    () => index.files.filter((file) => isSourceFile(file)),
    [index.files],
  );

  useEffect(() => {
    if (selectedPath) {
      return;
    }
    const first =
      findEntryPoints(index, 1)[0]?.path ??
      sourceFiles.find((file) => !file.isBinary)?.path ??
      index.files[0]?.path;
    if (first) {
      onSelectPath(first);
    }
  }, [index, onSelectPath, selectedPath, sourceFiles]);

  useEffect(() => {
    setShowAllLines(false);
    setHighlightLine(null);
    setFunctionName("");
    setQuestion("");
    setWalkthroughSection(0);
    setDependants(null);
    setScanError(null);
    setMode("summary");
  }, [selectedPath]);

  useEffect(() => {
    if (highlightLine === null) {
      return;
    }
    document
      .getElementById(`file-line-${highlightLine}`)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [highlightLine, showAllLines]);

  const totalSections = Math.max(1, Math.ceil(lines.length / AI_SECTION_LINES));
  const safeSection = Math.min(walkthroughSection, totalSections - 1);
  const sectionStartLine = safeSection * AI_SECTION_LINES + 1;
  const sectionEndLine = Math.min(lines.length, (safeSection + 1) * AI_SECTION_LINES);

  const currentKey = useMemo(() => {
    if (!selectedPath) {
      return null;
    }
    if (mode === "walkthrough" && totalSections > 1) {
      return `${selectedPath}:walkthrough:${safeSection}`;
    }
    if (mode === "functions") {
      return `${selectedPath}:functions:${functionName.trim().toLowerCase()}`;
    }
    if (mode === "ask") {
      return `${selectedPath}:ask:${question.trim()}`;
    }
    return `${selectedPath}:${mode}`;
  }, [functionName, mode, question, safeSection, selectedPath, totalSections]);

  const runPrompt = useCallback(
    async (key: string, prompt: string, filePaths: string[]) => {
      setErrors((current) => {
        if (!(key in current)) {
          return current;
        }
        const next = { ...current };
        delete next[key];
        return next;
      });
      setPendingKey(key);

      try {
        const result = await mutateAsync({
          repositoryId,
          messages: [{ role: "user", content: prompt }],
          filePaths,
        });
        setAnswers((current) => ({ ...current, [key]: result }));
      } catch (error) {
        setErrors((current) => ({ ...current, [key]: error }));
      } finally {
        setPendingKey(null);
      }
    },
    [mutateAsync, repositoryId],
  );

  useEffect(() => {
    if (
      mode !== "summary" ||
      !selectedPath ||
      !insight ||
      !aiReady ||
      !contentQuery.data ||
      contentQuery.data.file.isBinary
    ) {
      return;
    }

    const key = `${selectedPath}:summary`;
    if (answers[key] || errors[key] || pendingKey) {
      return;
    }

    void runPrompt(key, buildSummaryPrompt(selectedPath, insight.lineCount), [selectedPath]);
  }, [
    aiReady,
    answers,
    contentQuery.data,
    errors,
    insight,
    mode,
    pendingKey,
    runPrompt,
    selectedPath,
  ]);

  const currentPrompt = useMemo(() => {
    if (!selectedPath || !insight) {
      return null;
    }
    if (mode === "summary") {
      return buildSummaryPrompt(selectedPath, insight.lineCount);
    }
    if (mode === "walkthrough") {
      if (totalSections > 1 && safeSection > 0) {
        const numbered = lines
          .slice(sectionStartLine - 1, sectionEndLine)
          .map((line, index) => `${String(sectionStartLine + index).padStart(4, " ")} | ${line}`)
          .join("\n")
          .slice(0, AI_SECTION_MAX_CHARS);
        return buildWalkthroughPrompt(
          selectedPath,
          insight.lineCount,
          insight.functions.map((fn) => fn.name),
          { startLine: sectionStartLine, endLine: sectionEndLine, text: numbered },
        );
      }
      return buildWalkthroughPrompt(
        selectedPath,
        insight.lineCount,
        insight.functions.map((fn) => fn.name),
      );
    }
    if (mode === "functions") {
      return buildFunctionsPrompt(
        selectedPath,
        insight.functions.map((fn) => fn.name),
        functionName.trim(),
      );
    }
    if (mode === "beginner") {
      return buildBeginnerPrompt(selectedPath);
    }
    if (mode === "ask") {
      return question.trim().length > 0
        ? buildQuestionPrompt(selectedPath, question.trim())
        : null;
    }
    return null;
  }, [
    functionName,
    insight,
    lines,
    mode,
    question,
    safeSection,
    sectionEndLine,
    sectionStartLine,
    selectedPath,
    totalSections,
  ]);

  function generateCurrent() {
    if (!currentKey || !currentPrompt || pendingKey) {
      return;
    }
    const attachFiles =
      mode === "walkthrough" && safeSection > 0
        ? []
        : selectedPath
          ? [selectedPath]
          : [];
    void runPrompt(currentKey, currentPrompt, attachFiles);
  }

  const selectedFile = selectedPath ? index.filesByPath.get(selectedPath) : undefined;
  const currentAnswer = currentKey ? answers[currentKey] : undefined;
  const currentError = currentKey ? errors[currentKey] : undefined;
  const isCurrentPending = Boolean(currentKey && pendingKey === currentKey);
  const contentError = contentQuery.isError ? toApiError(contentQuery.error) : null;
  const binary = selectedFile?.isBinary || contentQuery.data?.file.isBinary;

  const directDependencies = useMemo(() => {
    if (!selectedPath || !insight) {
      return [];
    }
    return insight.imports.map((entry) => ({
      source: entry.source,
      line: entry.line,
      localPath: resolveLocalImport(selectedPath, entry.source, index),
    }));
  }, [index, insight, selectedPath]);

  async function scanDependants() {
    if (!selectedPath || scanning || !contentQuery.data) {
      return;
    }

    const target = selectedPath;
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
        const leftScore =
          leftDirectory === targetDirectory
            ? 0
            : leftDirectory.startsWith(targetDirectory)
              ? 1
              : leftDirectory.length > 0
                ? 2
                : 3;
        const rightScore =
          rightDirectory === targetDirectory
            ? 0
            : rightDirectory.startsWith(targetDirectory)
              ? 1
              : rightDirectory.length > 0
                ? 2
                : 3;
        return leftScore - rightScore || left.path.localeCompare(right.path);
      });

    const totalCandidates = candidates.length;
    const queue = candidates.slice(0, 24);
    const importers = new Set<string>();
    let scanned = 0;

    setScanning(true);
    setScanError(null);
    setDependants(null);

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
          // A single unreadable file must not abort the impact scan.
        }
      }
    }

    await Promise.all(Array.from({ length: 4 }, () => worker()));
    setScanning(false);
    setDependants({
      target,
      scanned,
      totalCandidates,
      importers: Array.from(importers).sort(),
    });
  }

  function jumpToLine(line: number) {
    if (line > INITIAL_VISIBLE_LINES) {
      setShowAllLines(true);
    }
    setHighlightLine(line);
  }

  const githubUrl = selectedPath
    ? buildFileUrl(repositoryFullName, defaultBranch, selectedPath)
    : null;

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">
      <section className={`${panelClass} flex min-h-[420px] flex-col overflow-hidden xl:max-h-[calc(100vh-220px)]`}>
        <div className="border-b border-border/80 p-4">
          <h3 className={sectionHeadingClass}>Files</h3>
          <p className="mt-1 text-xs text-muted tabular-nums">
            {sourceFiles.length} source files · {index.files.length} total
          </p>
        </div>
        <FilePicker
          files={index.files}
          selectedPath={selectedPath}
          onSelect={onSelectPath}
        />
      </section>

      <div className="min-w-0 space-y-5">
        {!selectedPath ? (
          <section className={`${panelClass} flex min-h-64 items-center justify-center p-6`}>
            <p className="text-sm text-muted">
              Select a file to inspect its source and explanation.
            </p>
          </section>
        ) : (
          <>
            <section className={`${panelClass} overflow-hidden`}>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/80 p-4 sm:p-5">
                <div className="min-w-0">
                  <h3 className="flex items-center gap-2 font-mono text-sm font-semibold text-foreground">
                    <Code2 className="size-4 shrink-0 text-muted" aria-hidden="true" />
                    <span className="truncate">{selectedPath}</span>
                  </h3>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {selectedFile?.language ? (
                      <span className={badgeClass}>{selectedFile.language}</span>
                    ) : null}
                    {selectedFile?.size !== null && selectedFile?.size !== undefined ? (
                      <span className={badgeClass}>{formatBytes(selectedFile.size)}</span>
                    ) : null}
                    {insight ? <span className={badgeClass}>{insight.lineCount} lines</span> : null}
                    {contentQuery.data ? (
                      <span className={badgeClass}>source: {contentQuery.data.source}</span>
                    ) : null}
                    {binary ? <span className={badgeClass}>binary</span> : null}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {githubUrl ? (
                    <a
                      href={githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={secondaryButtonClass}
                    >
                      Open on GitHub
                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
              </div>

              {contentQuery.isPending ? (
                <p className="flex items-center gap-2 p-5 text-xs font-medium text-muted" role="status">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Loading file content…
                </p>
              ) : contentError ? (
                <div className="p-4" role="alert">
                  <p className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/5 px-3.5 py-2.5 text-xs leading-5 text-red-300">
                    <FileWarning className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    {contentError.message}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 items-start gap-0 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
                  <div className="min-w-0 border-b border-border/80 xl:border-r xl:border-b-0">
                    <div className="flex items-center justify-between gap-2 border-b border-border/80 bg-background/60 px-4 py-2.5">
                      <h4 className={sectionHeadingClass}>Source</h4>
                      {lines.length > INITIAL_VISIBLE_LINES ? (
                        <button
                          type="button"
                          onClick={() => setShowAllLines((value) => !value)}
                          className={subtleButtonClass}
                        >
                          <ChevronDown
                            className={`size-3.5 transition-transform ${showAllLines ? "rotate-180" : ""}`}
                            aria-hidden="true"
                          />
                          {showAllLines
                            ? `Show first ${INITIAL_VISIBLE_LINES}`
                            : `Show all ${lines.length}`}
                        </button>
                      ) : null}
                    </div>
                    <div className="scrollbar-thin max-h-[640px] overflow-auto">
                      <pre className="min-w-max p-3.5 font-mono text-[11.5px] leading-5 text-muted">
                        {visibleLines.map((line, index) => {
                          const lineNumber = index + 1;
                          return (
                            <span
                              key={lineNumber}
                              id={`file-line-${lineNumber}`}
                              className={`block ${
                                highlightLine === lineNumber ? "bg-accent/[0.18] text-foreground" : ""
                              }`}
                            >
                              <span className="mr-3 inline-block w-10 shrink-0 text-right text-muted/50 select-none">
                                {lineNumber}
                              </span>
                              {line || " "}
                            </span>
                          );
                        })}
                      </pre>
                    </div>
                  </div>

                  <div className="min-w-0">
                    <div className="border-b border-border/80 bg-background/60 px-4 py-2.5">
                      <h4 className={sectionHeadingClass}>Deep file logic</h4>
                    </div>
                    <div className="space-y-3.5 p-4">
                      <div className="flex flex-wrap gap-1.5">
                        {MODES.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setMode(item.id)}
                            aria-pressed={mode === item.id}
                            className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none ${
                              mode === item.id
                                ? "border-accent/60 bg-accent/[0.14] text-foreground"
                                : "border-border/80 bg-background/80 text-muted hover:border-accent/40 hover:text-foreground"
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>

                      {mode === "functions" ? (
                        <div className="space-y-1.5">
                          <label
                            htmlFor="function-name"
                            className="block text-xs font-medium text-muted"
                          >
                            Function name (optional)
                          </label>
                          <input
                            id="function-name"
                            value={functionName}
                            onChange={(event) => setFunctionName(event.target.value)}
                            placeholder="e.g. createSession"
                            className="w-full rounded-lg border border-border/80 bg-background/80 px-3 py-2 font-mono text-xs text-foreground placeholder:text-muted/60 focus:border-accent/60 focus:ring-2 focus:ring-accent/25 focus:outline-none"
                          />
                          {insight && insight.functions.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {insight.functions.slice(0, 12).map((fn) => (
                                <button
                                  key={`${fn.name}-${fn.line}`}
                                  type="button"
                                  onClick={() => setFunctionName(fn.name)}
                                  className={`${badgeClass} font-mono transition-colors hover:border-accent/50 hover:text-foreground`}
                                >
                                  {fn.name}
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      ) : null}

                      {mode === "ask" ? (
                        <div className="space-y-1.5">
                          <label
                            htmlFor="file-question"
                            className="block text-xs font-medium text-muted"
                          >
                            Question about this file
                          </label>
                          <textarea
                            id="file-question"
                            value={question}
                            onChange={(event) => setQuestion(event.target.value)}
                            rows={3}
                            placeholder="What happens when validation fails?"
                            className={textareaClass}
                          />
                        </div>
                      ) : null}

                      {mode === "walkthrough" && totalSections > 1 ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-background/60 px-3 py-2">
                          <span className="text-xs font-medium text-muted">
                            Section {safeSection + 1} of {totalSections} · lines {sectionStartLine}–
                            {sectionEndLine}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setWalkthroughSection((value) => Math.max(0, value - 1))
                              }
                              disabled={safeSection === 0}
                              className={subtleButtonClass}
                            >
                              Previous
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setWalkthroughSection((value) =>
                                  Math.min(totalSections - 1, value + 1),
                                )
                              }
                              disabled={safeSection >= totalSections - 1}
                              className={subtleButtonClass}
                            >
                              Next section
                            </button>
                          </div>
                        </div>
                      ) : null}

                      {lines.length > AI_SECTION_LINES || content.length > 8_000 ? (
                        <p className="text-xs leading-relaxed text-muted">
                          Large file: server file attachments are capped at {AI_SECTION_LINES} lines /
                          8,000 chars per request. Use Walkthrough sections to inspect later lines.
                        </p>
                      ) : null}

                      {aiReady ? null : (
                        <p className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2.5 text-xs leading-relaxed text-amber-200">
                          No AI key is configured. Add an OpenRouter key in AI settings to enable
                          file explanations. Source and deterministic insights remain available.
                        </p>
                      )}

                      <button
                        type="button"
                        onClick={generateCurrent}
                        disabled={
                          !currentPrompt ||
                          !aiReady ||
                          Boolean(pendingKey) ||
                          Boolean(binary)
                        }
                        className={primaryButtonClass}
                      >
                        <Sparkles className="size-3.5" aria-hidden="true" />
                        {isCurrentPending
                          ? "Generating…"
                          : mode === "summary"
                            ? "Refresh summary"
                            : "Generate explanation"}
                      </button>

                      {binary ? (
                        <p className="text-xs leading-relaxed text-muted">
                          Binary files are not sent to the AI. Select a text source file.
                        </p>
                      ) : null}

                      {currentError ? (
                        <AiAnswer
                          error={currentError}
                          onRetry={generateCurrent}
                          onOpenAiSettings={onOpenAiSettings}
                        />
                      ) : isCurrentPending ? (
                        <AiAnswer pending />
                      ) : currentAnswer ? (
                        <AiAnswer
                          content={currentAnswer.content}
                          model={currentAnswer.model}
                          usage={currentAnswer.usage}
                          usedUserKey={currentAnswer.usedUserKey}
                          onRetry={generateCurrent}
                          onOpenAiSettings={onOpenAiSettings}
                        />
                      ) : (
                        <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-xs leading-relaxed text-muted">
                          {aiReady
                            ? mode === "summary"
                              ? "The quick summary starts automatically once the file content loads."
                              : "Choose Generate explanation to run this mode."
                            : "Add an AI key to generate a file explanation."}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </section>

            {insight ? (
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                <section className={`${panelClass} p-5`}>
                  <h4 className={sectionHeadingClass}>
                    Imports ({insight.imports.length})
                  </h4>
                  {directDependencies.length === 0 ? (
                    <p className="mt-2 text-xs text-muted">No imports detected.</p>
                  ) : (
                    <ul className="mt-2.5 space-y-1.5">
                      {directDependencies.slice(0, 30).map((dependency) => (
                        <li
                          key={`${dependency.source}-${dependency.line}`}
                          className="flex items-center gap-2"
                        >
                          <button
                            type="button"
                            onClick={() => jumpToLine(dependency.line)}
                            className={`${subtleButtonClass} font-mono`}
                          >
                            L{dependency.line}
                          </button>
                          {dependency.localPath ? (
                            <button
                              type="button"
                              onClick={() => onSelectPath(dependency.localPath as string)}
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
                </section>

                <section className={`${panelClass} p-5`}>
                  <h4 className={sectionHeadingClass}>Exports & functions</h4>
                  <div className="mt-2.5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <p className="text-xs font-medium text-muted">
                        Exports ({insight.exports.length})
                      </p>
                      {insight.exports.length === 0 ? (
                        <p className="mt-1.5 text-xs text-muted">None detected.</p>
                      ) : (
                        <ul className="mt-1.5 space-y-1">
                          {insight.exports.slice(0, 16).map((entry) => (
                            <li key={`${entry.name}-${entry.line}`}>
                              <button
                                type="button"
                                onClick={() => jumpToLine(entry.line)}
                                className="w-full truncate text-left font-mono text-xs text-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                              >
                                {entry.name} <span className="text-muted/60">L{entry.line}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-medium text-muted">
                        Functions ({insight.functions.length})
                      </p>
                      {insight.functions.length === 0 ? (
                        <p className="mt-1.5 text-xs text-muted">None detected.</p>
                      ) : (
                        <ul className="mt-1.5 space-y-1">
                          {insight.functions.slice(0, 16).map((entry) => (
                            <li key={`${entry.name}-${entry.line}`}>
                              <button
                                type="button"
                                onClick={() => {
                                  setMode("functions");
                                  setFunctionName(entry.name);
                                  jumpToLine(entry.line);
                                }}
                                className="w-full truncate text-left font-mono text-xs text-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                              >
                                {entry.name} <span className="text-muted/60">L{entry.line}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </section>

                <section className={`${panelClass} p-5`}>
                  <h4 className={sectionHeadingClass}>Risk signals</h4>
                  {insight.risks.length === 0 ? (
                    <p className="mt-2 text-xs text-muted">
                      No structural risk signals detected in this file.
                    </p>
                  ) : (
                    <ul className="mt-2.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-muted">
                      {insight.risks.map((risk) => (
                        <li key={risk}>{risk}</li>
                      ))}
                    </ul>
                  )}
                  {insight.todos.length > 0 ? (
                    <div className="mt-3.5">
                      <p className="text-xs font-medium text-muted">
                        TODO / FIXME
                      </p>
                      <ul className="mt-1.5 space-y-1">
                        {insight.todos.slice(0, 10).map((todo) => (
                          <li key={`${todo.label}-${todo.line}`}>
                            <button
                              type="button"
                              onClick={() => jumpToLine(todo.line)}
                              className="text-left font-mono text-xs text-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                            >
                              L{todo.line} · {todo.label} · {todo.text || "no detail"}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  <p className={`mt-3 ${evidenceNoteClass}`}>
                    Heuristic checks only. They do not prove the file is unsafe.
                  </p>
                </section>

                <section className={`${panelClass} p-5`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className={sectionHeadingClass}>Change impact</h4>
                    <button
                      type="button"
                      onClick={() => void scanDependants()}
                      disabled={scanning || !contentQuery.data || Boolean(binary)}
                      className={secondaryButtonClass}
                    >
                      <Waypoints className="size-3.5" aria-hidden="true" />
                      {scanning ? "Scanning…" : "Find likely dependants"}
                    </button>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    Scans up to 24 nearby source files for imports or references to this file. This
                    is a bounded heuristic, not a complete call graph.
                  </p>

                  {scanError ? (
                    <p className="mt-2.5 rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-xs text-red-300">
                      {scanError}
                    </p>
                  ) : null}

                  {dependants ? (
                    <div className="mt-3 space-y-2">
                      <p className="text-xs text-muted">
                        Scanned {dependants.scanned} of {dependants.totalCandidates} candidate
                        source files.
                      </p>
                      {dependants.importers.length === 0 ? (
                        <p className="text-xs text-muted">
                          No direct dependants were found in the scanned set. Widen the scan by
                          inspecting the relevant folders manually.
                        </p>
                      ) : (
                        <ul className="space-y-1">
                          {dependants.importers.map((path) => (
                            <li key={path}>
                              <button
                                type="button"
                                onClick={() => onSelectPath(path)}
                                className="w-full truncate rounded-md border border-border/80 bg-background/80 px-2.5 py-1.5 text-left font-mono text-xs text-muted transition-colors hover:border-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                              >
                                {shortPath(path, 72)}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : null}
                </section>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
