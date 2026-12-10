"use client";

import {
  Activity,
  ArrowUpRight,
  FileCode2,
  Folder,
  GitBranch,
  Info,
  Settings2,
} from "lucide-react";
import { RepositoryOverview } from "@/components/explore/repository-overview";
import {
  findConfigFiles,
  findEntryPoints,
  getHealthSignals,
  getImportantFolders,
  type RepositoryIndex,
} from "@/lib/explore/analysis";
import type { RepositoryOverview as RepositoryOverviewType } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import type { ExploreSection } from "./explorer-nav";
import {
  badgeClass,
  evidenceNoteClass,
  panelClass,
  sectionHeadingClass,
  subtleButtonClass,
} from "./ui";


interface OverviewPanelProps {
  overview: RepositoryOverviewType;
  index: RepositoryIndex;
  onOpenFile: (path: string) => void;
  onOpenFolder: (path: string) => void;
  onOpenSection: (section: ExploreSection) => void;
}

function Card({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className={`${panelClass} p-5 sm:p-6`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className={sectionHeadingClass}>{title}</h3>
        {action}
      </div>
      <div className="mt-3.5">{children}</div>
    </section>
  );
}

function EmptyLine({ children }: { children: React.ReactNode }) {
  return <p className="text-[13px] leading-relaxed text-muted">{children}</p>;
}

const FRAMEWORK_CATEGORIES = new Set([
  "framework",
  "runtime",
  "library",
  "styling",
]);

interface ChipItem {
  key: string;
  name: string;
  title?: string;
}

function StackRow({
  label,
  items,
  emptyText,
}: {
  label: string;
  items: ChipItem[];
  emptyText: string;
}) {
  return (
    <div className="grid grid-cols-1 gap-2 border-b border-border/60 py-3.5 first:pt-0 last:border-0 last:pb-0 sm:grid-cols-[92px_1fr] sm:gap-4">
      <h4 className="text-[11px] font-semibold tracking-[0.08em] text-muted uppercase sm:pt-1.5">
        {label}
      </h4>
      {items.length === 0 ? (
        <p className="text-xs leading-6 text-muted/70">{emptyText}</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {items.map((item) => (
            <li key={item.key}>
              <span
                title={item.title}
                className="inline-flex items-center rounded-md border border-border/80 bg-background/70 px-2 py-1 font-mono text-[11px] text-foreground transition-colors hover:border-accent/50 hover:text-accent-soft"
              >
                {item.name}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function OverviewPanel({
  overview,
  index,
  onOpenFile,
  onOpenFolder,
  onOpenSection,
}: OverviewPanelProps) {
  const importantFolders = getImportantFolders(index, 8);
  const entryPoints = findEntryPoints(index, 8);
  const configFiles = findConfigFiles(index, 14);
  const healthSignals = getHealthSignals(index, overview.frameworkInfo);
  const summary =
    overview.latestCompletedAnalysis?.summary ?? overview.description ?? null;

  const languageItems: ChipItem[] = overview.languages.map((language) => ({
    key: `lang-${language.language}`,
    name: language.language,
    title: `${language.files} ${language.files === 1 ? "file" : "files"}`,
  }));

  const frameworkItems: ChipItem[] = overview.technologies
    .filter((technology) => FRAMEWORK_CATEGORIES.has(technology.category))
    .map((technology) => ({
      key: `framework-${technology.category}-${technology.name}`,
      name: technology.name,
      title:
        technology.evidence.length > 0
          ? `Evidence: ${technology.evidence.join(", ")}`
          : undefined,
    }));

  const toolItems: ChipItem[] = overview.technologies
    .filter((technology) => !FRAMEWORK_CATEGORIES.has(technology.category))
    .map((technology) => ({
      key: `tool-${technology.category}-${technology.name}`,
      name: technology.name,
      title:
        technology.evidence.length > 0
          ? `Evidence: ${technology.evidence.join(", ")}`
          : undefined,
    }));

  return (
    <div className="space-y-5">
      <RepositoryOverview overview={overview} />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card
          title="Project summary"
          action={
            <span className={badgeClass}>
              {overview.latestCompletedAnalysis ? "static analysis" : "description"}
            </span>
          }
        >
          {summary ? (
            <p className="text-[13.5px] leading-relaxed text-muted">{summary}</p>
          ) : (
            <EmptyLine>
              No summary or description is available. Run an analysis to populate deterministic
              repository details.
            </EmptyLine>
          )}
          <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border/80 bg-border/80">
            <div className="bg-background/80 p-3.5">
              <dt className="text-xs font-medium text-muted">Files</dt>
              <dd className="mt-1 text-base font-semibold text-foreground tabular-nums">{formatNumber(index.files.length)}</dd>
            </div>
            <div className="bg-background/80 p-3.5">
              <dt className="text-xs font-medium text-muted">Folders</dt>
              <dd className="mt-1 text-base font-semibold text-foreground tabular-nums">
                {formatNumber(index.folders.filter((folder) => folder.path !== "").length)}
              </dd>
            </div>
            <div className="bg-background/80 p-3.5">
              <dt className="text-xs font-medium text-muted">Languages</dt>
              <dd className="mt-1 text-base font-semibold text-foreground tabular-nums">{overview.languages.length}</dd>
            </div>
            <div className="bg-background/80 p-3.5">
              <dt className="text-xs font-medium text-muted">Analyses</dt>
              <dd className="mt-1 text-base font-semibold text-foreground tabular-nums">{overview.analysisCount}</dd>
            </div>
          </dl>
          {overview.frameworkInfo?.treeTruncated ? (
            <p className="mt-3 flex items-start gap-2 text-xs leading-5 text-amber-300/90">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              The stored tree was truncated during import. Counts and folder inference may be
              partial.
            </p>
          ) : null}
        </Card>

        <Card
          title="Analysis scope"
          action={
            <span className={badgeClass}>
              <GitBranch className="mr-1.5 size-3" aria-hidden="true" />
              default only
            </span>
          }
        >
          <p className="text-[13.5px] leading-relaxed text-muted">
            Selected analysis branch:{" "}
            <span className="font-mono text-xs font-medium text-foreground">{overview.defaultBranch ?? "unknown"}</span>
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            The backend currently indexes the default branch. Other branches are not listed here
            because they have not been analysed, so they are not claimed as available.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onOpenSection("folders")}
              className={subtleButtonClass}
            >
              Browse folders
              <ArrowUpRight className="size-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onOpenSection("files")}
              className={subtleButtonClass}
            >
              Open a file
              <ArrowUpRight className="size-3" aria-hidden="true" />
            </button>
          </div>
        </Card>

        <Card
          title="Tech Stack and Languages"
          action={
            <span className={badgeClass}>
              {overview.technologies.length} detected
            </span>
          }
        >
          <StackRow
            label="Languages"
            items={languageItems}
            emptyText="No languages were detected."
          />
          <StackRow
            label="Frameworks"
            items={frameworkItems}
            emptyText="No frameworks or libraries were detected."
          />
          <StackRow
            label="Tools"
            items={toolItems}
            emptyText="No tooling, testing, or infrastructure was detected."
          />
        </Card>

        <Card
          title="Important folders"
          action={
            <button
              type="button"
              onClick={() => onOpenSection("folders")}
              className={subtleButtonClass}
            >
              Open folder explorer
            </button>
          }
        >
          {importantFolders.length === 0 ? (
            <EmptyLine>No folders were stored for this analysis.</EmptyLine>
          ) : (
            <ul className="space-y-1">
              {importantFolders.map((folder) => (
                <li key={folder.path}>
                  <button
                    type="button"
                    onClick={() => onOpenFolder(folder.path)}
                    className="flex w-full items-start gap-2 rounded border border-transparent px-2 py-1.5 text-left transition-colors hover:border-border hover:bg-background focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                  >
                    <Folder className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-xs text-foreground">
                        {folder.path}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {folder.reasons.join(" · ")}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Entry points">
          {entryPoints.length === 0 ? (
            <EmptyLine>
              No conventional entry-point filenames were found. This is a heuristic, not proof
              that the application has no entry point.
            </EmptyLine>
          ) : (
            <ul className="space-y-1">
              {entryPoints.map((entry) => (
                <li key={entry.path}>
                  <button
                    type="button"
                    onClick={() => onOpenFile(entry.path)}
                    className="flex w-full items-start gap-2 rounded border border-transparent px-2 py-1.5 text-left transition-colors hover:border-border hover:bg-background focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                  >
                    <FileCode2 className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-xs text-foreground">
                        {entry.path}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {entry.reason}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title="Configuration overview"
          action={<Settings2 className="size-3.5 text-muted" aria-hidden="true" />}
        >
          {configFiles.length === 0 ? (
            <EmptyLine>No common configuration files were detected.</EmptyLine>
          ) : (
            <ul className="space-y-1">
              {configFiles.map((file) => (
                <li key={file.path}>
                  <button
                    type="button"
                    onClick={() => onOpenFile(file.path)}
                    className="flex w-full items-start gap-2 rounded border border-transparent px-2 py-1.5 text-left transition-colors hover:border-border hover:bg-background focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                  >
                    <Settings2 className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-xs text-foreground">
                        {file.path}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {file.reason}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title="Repository health indicators"
          action={<Activity className="size-3.5 text-muted" aria-hidden="true" />}
        >
          <ul className="space-y-2">
            {healthSignals.map((signal) => (
              <li key={signal.label} className="flex items-start gap-2">
                <span
                  className={`mt-1 size-1.5 shrink-0 rounded-full ${
                    signal.status === "present"
                      ? "bg-accent"
                      : signal.status === "missing"
                        ? "bg-zinc-500"
                        : "bg-amber-400"
                  }`}
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      {signal.label}
                    </span>
                    <span className="rounded bg-background/80 px-1.5 py-0.5 text-[11px] font-medium text-muted">
                      {signal.status}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                    {signal.detail}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className={`mt-3 ${evidenceNoteClass}`}>
            These are structural signals from the indexed tree and detector output, not a code
            quality score.
          </p>
        </Card>
      </div>
    </div>
  );
}
