"use client";

import {
  BookOpen,
  CheckSquare,
  GraduationCap,
  Lightbulb,
  MessageSquareText,
  Route,
  Sparkles,
  Wrench,
} from "lucide-react";
import { useMemo } from "react";
import type { RepositoryOverview } from "@/lib/api/types";
import {
  findConfigFiles,
  findEntryPoints,
  getImportantFolders,
  getHealthSignals,
  isTestFile,
  type RepositoryIndex,
} from "@/lib/explore/analysis";
import { AiTaskCard } from "./ai-task-card";
import {
  badgeClass,
  evidenceNoteClass,
  panelClass,
  sectionHeadingClass,
  subtleButtonClass,
} from "./ui";

interface OnboardingPanelProps {
  repositoryId: string;
  index: RepositoryIndex;
  overview: RepositoryOverview;
  onOpenFile: (path: string) => void;
  onOpenFolder: (path: string) => void;
  onOpenAiSettings?: () => void;
}

interface LearningStep {
  title: string;
  detail: string;
  paths: string[];
}

function unique(values: Array<string | undefined | null>): string[] {
  return Array.from(new Set(values.filter((value): value is string => Boolean(value))));
}

export function OnboardingPanel({
  repositoryId,
  index,
  overview,
  onOpenFile,
  onOpenFolder,
  onOpenAiSettings,
}: OnboardingPanelProps) {
  const entryPoints = useMemo(() => findEntryPoints(index, 3), [index]);
  const configFiles = useMemo(() => findConfigFiles(index, 10), [index]);
  const importantFolders = useMemo(() => getImportantFolders(index, 6), [index]);
  const tests = useMemo(
    () => index.files.filter((file) => isTestFile(file.path)).slice(0, 4),
    [index.files],
  );
  const healthSignals = useMemo(
    () => getHealthSignals(index, overview.frameworkInfo),
    [index, overview.frameworkInfo],
  );

  const routeFiles = useMemo(
    () =>
      index.files
        .filter((file) =>
          /(?:^|\/)(?:routes?|routers?|controllers?|api|handlers?)\//i.test(file.path),
        )
        .slice(0, 4),
    [index.files],
  );

  const serviceFiles = useMemo(
    () =>
      index.files
        .filter((file) => /(?:^|\/)(?:services?|lib|domain|use-cases?)\//i.test(file.path))
        .slice(0, 4),
    [index.files],
  );

  const dataFiles = useMemo(
    () =>
      index.files
        .filter(
          (file) =>
            /\.(?:prisma|sql)$/i.test(file.path) ||
            /(?:^|\/)(?:migrations?|schema|models?|entities)\//i.test(file.path),
        )
        .slice(0, 4),
    [index.files],
  );

  const learningPath = useMemo<LearningStep[]>(() => {
    const steps: LearningStep[] = [];

    if (entryPoints.length > 0) {
      steps.push({
        title: "Start at the application entry",
        detail:
          "Open the startup file and read how the application is created, configured, and mounted.",
        paths: entryPoints.slice(0, 2).map((entry) => entry.path),
      });
    }

    if (configFiles.length > 0) {
      steps.push({
        title: "Learn how the project is configured",
        detail:
          "Read the package manifest and important configuration files to learn scripts, dependencies, and environment setup.",
        paths: configFiles.slice(0, 3).map((file) => file.path),
      });
    }

    if (routeFiles.length > 0) {
      steps.push({
        title: "Follow a request from the outside in",
        detail:
          "Pick a route file, then follow the handler into services and data access to see a complete flow.",
        paths: routeFiles.map((file) => file.path),
      });
    }

    if (serviceFiles.length > 0) {
      steps.push({
        title: "Understand the domain logic",
        detail:
          "Read service and shared modules to learn the core rules the application enforces.",
        paths: serviceFiles.map((file) => file.path),
      });
    }

    if (dataFiles.length > 0) {
      steps.push({
        title: "Inspect the data model",
        detail:
          "Read schemas, models, or migrations to learn the entities and relationships the code operates on.",
        paths: dataFiles.map((file) => file.path),
      });
    }

    if (tests.length > 0) {
      steps.push({
        title: "Read the tests for expected behaviour",
        detail:
          "Tests document intended behaviour and edge cases. Use them as a guide before changing code.",
        paths: tests.map((file) => file.path),
      });
    } else {
      steps.push({
        title: "Locate the verification workflow",
        detail:
          "No test-like files were detected by path. Check the manifest scripts and CI configuration for how the project is verified.",
        paths: configFiles.slice(0, 2).map((file) => file.path),
      });
    }

    if (tests.length > 0 && index.folders.length > 0) {
      steps.push({
        title: "Make a small, safe first change",
        detail:
          "Choose a test-covered area first, run the tests, and keep the change small enough to verify.",
        paths: tests.slice(0, 2).map((file) => file.path),
      });
    }

    return steps;
  }, [configFiles, dataFiles, entryPoints, index.folders.length, routeFiles, serviceFiles, tests]);

  const contributionGuide = useMemo(() => {
    const manifest = configFiles.find((file) => /package\.json$/i.test(file.path));
    const envFile = configFiles.find((file) => /\.env/i.test(file.path));
    const container = configFiles.find((file) => /Dockerfile|docker-compose/i.test(file.path));
    const ci = configFiles.find((file) => /\.github\/workflows\//i.test(file.path));

    return {
      setup: unique([manifest?.path, envFile?.path, container?.path]),
      modules: importantFolders.slice(0, 5),
      workflow: unique([
        ci?.path,
        tests[0]?.path,
        configFiles.find((file) => /(?:Makefile|pyproject|go\.mod|Cargo\.toml)/i.test(file.path))
          ?.path,
      ]),
      starter: tests.length > 0 ? tests.slice(0, 2).map((file) => file.path) : [],
    };
  }, [configFiles, importantFolders, tests]);

  const languageNames = useMemo(
    () => overview.languages.slice(0, 6).map((language) => language.language),
    [overview.languages],
  );

  const categoryNames = useMemo(() => {
    const values = new Set<string>();
    for (const folder of importantFolders) {
      values.add(folder.category);
    }
    return Array.from(values);
  }, [importantFolders]);

  const evidenceFiles = useMemo(
    () =>
      unique([
        ...entryPoints.map((entry) => entry.path),
        ...routeFiles.map((file) => file.path),
        ...dataFiles.map((file) => file.path),
        ...tests.map((file) => file.path),
      ]).slice(0, 4),
    [dataFiles, entryPoints, routeFiles, tests],
  );

  const learningPathPrompt = useMemo(() => {
    const steps = learningPath
      .map(
        (step, stepIndex) =>
          `${stepIndex + 1}. ${step.title} (evidence: ${step.paths.join(", ") || "none"})`,
      )
      .join("\n");

    return [
      "Create a beginner-friendly learning path for this repository.",
      "Use only the deterministic evidence below and any attached source files.",
      "For each step explain what to read, what to look for, and why it matters.",
      "Do not invent modules, commands, or behaviour. Mark anything unverified as not established.",
      "",
      `Repository: ${overview.fullName}`,
      `Primary language: ${overview.primaryLanguage ?? "unknown"}`,
      `Detected languages: ${languageNames.join(", ") || "unknown"}`,
      `Learning steps from the indexed tree:`,
      steps || "No steps could be inferred.",
      `Important folders: ${importantFolders.map((folder) => folder.path).join(", ") || "none"}`,
    ].join("\n");
  }, [importantFolders, languageNames, learningPath, overview.fullName, overview.primaryLanguage]);

  const contributionPrompt = useMemo(() => {
    return [
      "Write a contribution guide for a developer making their first change in this repository.",
      "Ground every instruction in the deterministic evidence below and the attached files.",
      "Do not invent scripts, commands, or file names. If setup commands are not attached,",
      "say that the manifest must be read instead of guessing.",
      "",
      `Repository: ${overview.fullName}`,
      `Setup evidence: ${contributionGuide.setup.join(", ") || "none"}`,
      `Important modules: ${
        contributionGuide.modules.map((folder) => folder.path).join(", ") || "none"
      }`,
      `Workflow evidence: ${contributionGuide.workflow.join(", ") || "none"}`,
      `Starter areas: ${contributionGuide.starter.join(", ") || "not established"}`,
      `Health signals: ${healthSignals
        .map((signal) => `${signal.label}=${signal.status}`)
        .join(", ")}`,
      "",
      "Cover setup, important modules, contribution workflow, and safe starter areas.",
    ].join("\n");
  }, [contributionGuide, healthSignals, overview.fullName]);

  const challengesPrompt = useMemo(() => {
    return [
      "Create three repository-specific coding challenges for a newcomer.",
      "Each challenge must reference real files or folders listed below and explain the learning goal.",
      "Order them from easier to harder. Do not invent features that the repository may not have.",
      "If there is not enough evidence for a challenge, say so instead of fabricating one.",
      "",
      `Repository: ${overview.fullName}`,
      `Detected patterns: ${categoryNames.join(", ") || "not established"}`,
      `Important folders: ${importantFolders.map((folder) => folder.path).join(", ") || "none"}`,
      `Test files: ${tests.map((file) => file.path).join(", ") || "none"}`,
      `Route files: ${routeFiles.map((file) => file.path).join(", ") || "none"}`,
    ].join("\n");
  }, [categoryNames, importantFolders, overview.fullName, routeFiles, tests]);

  const interviewPrompt = useMemo(() => {
    return [
      "Generate project-based interview questions and model answers for this repository.",
      "Questions must be answerable from the repository structure and attached source files.",
      "For each question include a concise answer and the evidence path. Label inferences clearly.",
      "Do not ask about code you cannot see.",
      "",
      `Repository: ${overview.fullName}`,
      `Detected technologies: ${
        overview.technologies
          .slice(0, 10)
          .map((technology) => `${technology.name} (${technology.category})`)
          .join(", ") || "unknown"
      }`,
      `Important folders: ${importantFolders.map((folder) => folder.path).join(", ") || "none"}`,
    ].join("\n");
  }, [importantFolders, overview.fullName, overview.technologies]);

  const glossaryPrompt = useMemo(() => {
    return [
      "Create a glossary of project-specific terms and technologies for this repository.",
      "Use the detected technologies, languages, and folder names below. Explain each term in",
      "plain language and connect it to where it appears in this repository when evidence exists.",
      "Do not define terms that are not evidenced and do not invent project-specific meanings.",
      "",
      `Repository: ${overview.fullName}`,
      `Detected languages: ${languageNames.join(", ") || "unknown"}`,
      `Detected technologies: ${
        overview.technologies.map((technology) => `${technology.name} (${technology.category})`).join(", ") ||
        "unknown"
      }`,
      `Folder categories: ${categoryNames.join(", ") || "not established"}`,
    ].join("\n");
  }, [categoryNames, languageNames, overview.fullName, overview.technologies]);

  const knowledgeCheckPrompt = useMemo(() => {
    return [
      "Create a short knowledge check to test whether a newcomer understands this repository.",
      "Ask five questions grounded in the structure and attached files, then provide answers",
      "with file references. Do not test facts you cannot support with the provided evidence.",
      "",
      `Repository: ${overview.fullName}`,
      `Learning steps: ${learningPath.map((step) => step.title).join(" -> ")}`,
      `Important folders: ${importantFolders.map((folder) => folder.path).join(", ") || "none"}`,
    ].join("\n");
  }, [importantFolders, learningPath, overview.fullName]);

  const patternsPrompt = useMemo(() => {
    return [
      "Explain the notable code patterns used in this repository with real examples.",
      "Use the attached source files and structure. For each pattern give: the pattern, why it may",
      "exist here, an example file, and what a newcomer should know before changing it.",
      "Distinguish confirmed structure from inference.",
      "",
      `Repository: ${overview.fullName}`,
      `Detected architecture signals: ${
        overview.technologies.map((technology) => technology.name).join(", ") || "none"
      }`,
      `Folder categories: ${categoryNames.join(", ") || "not established"}`,
    ].join("\n");
  }, [categoryNames, overview.fullName, overview.technologies]);

  return (
    <div className="space-y-5">
      <section className={`${panelClass} p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className={sectionHeadingClass}>Suggested learning path</h3>
            <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-muted">
              A reading order inferred from the indexed tree: entry points, configuration, request
              flow, domain logic, data model, and tests.
            </p>
          </div>
          <span className={badgeClass}>
            <Route className="mr-1.5 size-3" aria-hidden="true" />
            {learningPath.length} steps
          </span>
        </div>

        {learningPath.length === 0 ? (
          <p className="mt-4 rounded-lg border border-dashed border-border p-4 text-sm text-muted">
            No learning path could be inferred yet. Import the repository again or browse the folder
            tree directly.
          </p>
        ) : (
          <ol className="mt-4 space-y-3.5">
            {learningPath.map((step, stepIndex) => (
              <li key={step.title} className="flex gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-accent/40 bg-accent/10 text-xs font-semibold text-accent-soft">
                  {stepIndex + 1}
                </span>
                <div className="min-w-0 flex-1 border-b border-border/80 pb-3.5 last:border-0 last:pb-0">
                  <p className="text-sm font-semibold text-foreground">
                    {step.title}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{step.detail}</p>
                  {step.paths.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {step.paths.map((path) => (
                        <button
                          key={path}
                          type="button"
                          onClick={() => onOpenFile(path)}
                          className={`${subtleButtonClass} max-w-full font-mono`}
                        >
                          <span className="truncate">{path}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        )}

        <p className={`mt-3 ${evidenceNoteClass}`}>
          Reading order is heuristic. It reflects filenames and folder categories, not a verified
          call graph.
        </p>
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className={`${panelClass} p-5 sm:p-6`}>
          <div className="flex items-center gap-2">
            <Wrench className="size-4 text-muted" aria-hidden="true" />
            <h3 className={sectionHeadingClass}>Contribution guide</h3>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            Setup, modules, and workflow evidence found in the repository. Commands are not guessed
            here — open the manifest and CI files to read the real scripts.
          </p>

          <div className="mt-4 space-y-3.5">
            <div>
              <h4 className="text-xs font-semibold text-muted">Setup</h4>
              {contributionGuide.setup.length === 0 ? (
                <p className="mt-1 text-xs text-muted">
                  No manifest, environment example, or container file was detected.
                </p>
              ) : (
                <ul className="mt-1.5 space-y-1">
                  {contributionGuide.setup.map((path) => (
                    <li key={path}>
                      <button
                        type="button"
                        onClick={() => onOpenFile(path)}
                        className="w-full truncate rounded-md border border-border/80 bg-background/80 px-2.5 py-1.5 text-left font-mono text-xs text-muted transition-colors hover:border-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                      >
                        {path}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h4 className="text-xs font-semibold text-muted">
                Important modules
              </h4>
              {contributionGuide.modules.length === 0 ? (
                <p className="mt-1 text-xs text-muted">No important folders inferred.</p>
              ) : (
                <ul className="mt-1.5 space-y-1">
                  {contributionGuide.modules.map((folder) => (
                    <li key={folder.path}>
                      <button
                        type="button"
                        onClick={() => onOpenFolder(folder.path)}
                        className="w-full truncate rounded-md border border-border/80 bg-background/80 px-2.5 py-1.5 text-left font-mono text-xs text-muted transition-colors hover:border-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                      >
                        {folder.path}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h4 className="text-xs font-semibold text-muted">
                Workflow & verification
              </h4>
              {contributionGuide.workflow.length === 0 ? (
                <p className="mt-1 text-xs text-muted">
                  No CI, test, or build workflow file was detected.
                </p>
              ) : (
                <ul className="mt-1.5 space-y-1">
                  {contributionGuide.workflow.map((path) => (
                    <li key={path}>
                      <button
                        type="button"
                        onClick={() => onOpenFile(path)}
                        className="w-full truncate rounded-md border border-border/80 bg-background/80 px-2.5 py-1.5 text-left font-mono text-xs text-muted transition-colors hover:border-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                      >
                        {path}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {contributionGuide.starter.length > 0 ? (
              <div>
                <h4 className="text-xs font-semibold text-muted">
                  Likely starter areas
                </h4>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {contributionGuide.starter.map((path) => (
                    <button
                      key={path}
                      type="button"
                      onClick={() => onOpenFile(path)}
                      className={`${badgeClass} max-w-full font-mono transition-colors hover:border-accent/40 hover:text-foreground`}
                    >
                      <span className="truncate">{path}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <p className={`mt-3.5 ${evidenceNoteClass}`}>
            Starter areas are suggestions based on test coverage, not a guarantee of easy changes.
          </p>
        </section>

        <section className={`${panelClass} p-5 sm:p-6`}>
          <div className="flex items-center gap-2">
            <GraduationCap className="size-4 text-muted" aria-hidden="true" />
            <h3 className={sectionHeadingClass}>Beginner mode</h3>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            Every explanation in the File Explorer has a Beginner explanation mode. Open a file and
            choose it to get plain-language, line-referenced explanations.
          </p>
          <div className="mt-3.5 flex flex-wrap gap-2">
            {entryPoints.slice(0, 3).map((entry) => (
              <button
                key={entry.path}
                type="button"
                onClick={() => onOpenFile(entry.path)}
                className={`${subtleButtonClass} font-mono`}
              >
                <BookOpen className="size-3.5" aria-hidden="true" />
                <span className="truncate">{entry.path}</span>
              </button>
            ))}
            {entryPoints.length === 0 ? (
              <p className="text-xs text-muted">
                No entry-point files were detected. Browse the File Explorer to pick a file.
              </p>
            ) : null}
          </div>

          <h4 className={`${sectionHeadingClass} mt-5`}>Repository glossary</h4>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {[...languageNames, ...categoryNames].slice(0, 14).map((term) => (
              <span key={term} className={badgeClass}>
                {term}
              </span>
            ))}
            {languageNames.length + categoryNames.length === 0 ? (
              <span className="text-xs text-muted">No glossary terms detected.</span>
            ) : null}
          </div>
          <p className={`mt-3.5 ${evidenceNoteClass}`}>
            Terms come from detected languages, technologies, and folder categories.
          </p>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <AiTaskCard
          repositoryId={repositoryId}
          title="Guided learning path"
          description="Turn the reading order into an explanation of what to read, what to look for, and why each step matters."
          actionLabel="Explain learning path"
          prompt={learningPathPrompt}
          filePaths={evidenceFiles}
          onOpenAiSettings={onOpenAiSettings}
          disabled={learningPath.length === 0}
        />
        <AiTaskCard
          repositoryId={repositoryId}
          title="Contribution guide"
          description="Generate setup, module, workflow, and starter-area guidance grounded in real repository files."
          actionLabel="Generate guide"
          prompt={contributionPrompt}
          filePaths={contributionGuide.setup.slice(0, 4)}
          onOpenAiSettings={onOpenAiSettings}
        />
        <AiTaskCard
          repositoryId={repositoryId}
          title="Coding challenges"
          description="Practice with repository-specific challenges that reference real files and folders."
          actionLabel="Create challenges"
          prompt={challengesPrompt}
          filePaths={evidenceFiles}
          onOpenAiSettings={onOpenAiSettings}
          disabled={index.files.length === 0}
        />
        <AiTaskCard
          repositoryId={repositoryId}
          title="Interview questions"
          description="Project-based questions and model answers with evidence paths, not generic trivia."
          actionLabel="Generate Q&A"
          prompt={interviewPrompt}
          filePaths={evidenceFiles}
          onOpenAiSettings={onOpenAiSettings}
          disabled={index.files.length === 0}
        />
        <AiTaskCard
          repositoryId={repositoryId}
          title="Knowledge check"
          description="Five evidence-grounded questions to test your understanding, with answers and file references."
          actionLabel="Create knowledge check"
          prompt={knowledgeCheckPrompt}
          filePaths={evidenceFiles}
          onOpenAiSettings={onOpenAiSettings}
          disabled={learningPath.length === 0}
        />
        <AiTaskCard
          repositoryId={repositoryId}
          title="Project glossary"
          description="Plain-language definitions for detected technologies, languages, and project-specific terms."
          actionLabel="Build glossary"
          prompt={glossaryPrompt}
          filePaths={evidenceFiles}
          onOpenAiSettings={onOpenAiSettings}
          disabled={overview.technologies.length === 0 && languageNames.length === 0}
        />
        <AiTaskCard
          repositoryId={repositoryId}
          title="Code patterns explained"
          description="Explain notable patterns in this codebase with examples a newcomer can follow."
          actionLabel="Explain patterns"
          prompt={patternsPrompt}
          filePaths={evidenceFiles}
          onOpenAiSettings={onOpenAiSettings}
          disabled={index.files.length === 0}
        />
      </div>

      <section className={`${panelClass} p-5 sm:p-6`}>
        <div className="flex items-center gap-2">
          <Lightbulb className="size-4 text-muted" aria-hidden="true" />
          <h3 className={sectionHeadingClass}>How to verify what the AI says</h3>
        </div>
        <ul className="mt-3.5 grid grid-cols-1 gap-2.5 text-xs leading-relaxed text-muted sm:grid-cols-2">
          <li className="flex gap-2.5 rounded-lg border border-border/80 bg-background/50 p-3">
            <CheckSquare className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Open the cited file and line range before relying on a claim.
          </li>
          <li className="flex gap-2.5 rounded-lg border border-border/80 bg-background/50 p-3">
            <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Treat AI text as interpretation; deterministic counts come from the stored tree.
          </li>
          <li className="flex gap-2.5 rounded-lg border border-border/80 bg-background/50 p-3">
            <MessageSquareText className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Use “not established” as a prompt to inspect more files, not a failure.
          </li>
          <li className="flex gap-2.5 rounded-lg border border-border/80 bg-background/50 p-3">
            <BookOpen className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Read the real manifest and CI files for setup and build commands.
          </li>
        </ul>
      </section>
    </div>
  );
}
