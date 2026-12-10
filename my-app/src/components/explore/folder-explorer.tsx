"use client";

import { Folder, Loader2, Search, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useAiChat } from "@/lib/hooks/use-ai";
import {
  dirname,
  filterRepositoryTree,
  folderCategoryLabel,
  getImportantFolders,
  isSourceFile,
  type ExploreFolder,
  type FolderCategory,
  type RepositoryIndex,
} from "@/lib/explore/analysis";
import { formatBytes } from "@/lib/format";
import { AiAnswer } from "./ai-answer";
import { ExplorerTree } from "./explorer-tree";
import {
  badgeClass,
  inputClass,
  panelClass,
  primaryButtonClass,
  sectionHeadingClass,
  selectClass,
  subtleButtonClass,
} from "./ui";

interface FolderExplorerProps {
  repositoryId: string;
  index: RepositoryIndex;
  selectedFolder: string | null;
  onSelectFolder: (path: string) => void;
  onOpenFile: (path: string) => void;
  onOpenAiSettings?: () => void;
}

function FolderExplanation({
  repositoryId,
  folder,
  onOpenAiSettings,
}: {
  repositoryId: string;
  folder: ExploreFolder;
  onOpenAiSettings?: () => void;
}) {
  const mutation = useAiChat();

  const prompt = useMemo(() => {
    const facts = [
      `Folder: ${folder.path || "(repository root)"}`,
      `Inferred category: ${folderCategoryLabel(folder.category)}`,
      `Files in this folder and descendants: ${folder.files.length}`,
      `Direct files: ${folder.directFiles.length}`,
      `Direct subfolders: ${folder.subfolders.length}`,
      `Languages: ${
        folder.languageStats
          .map((stat) => `${stat.language} (${stat.files} files)`)
          .join(", ") || "unknown"
      }`,
      `File types: ${
        folder.extensionStats
          .slice(0, 8)
          .map((stat) => `.${stat.extension} (${stat.files})`)
          .join(", ") || "unknown"
      }`,
      `Direct files: ${folder.directFiles
        .slice(0, 25)
        .map((file) => file.path)
        .join(", ") || "none"}`,
      `Subfolders: ${folder.subfolders.slice(0, 20).join(", ") || "none"}`,
    ];

    return [
      "Explain the responsibility of this folder to a developer who is new to the repository.",
      "Use the deterministic folder facts below and any attached source files.",
      "Cover: what likely belongs here, how it relates to other layers, important entry files,",
      "and what to check before editing. Do not invent files, routes, or behaviour.",
      "Where the folder name is ambiguous, say that the classification is inferred.",
      "",
      ...facts,
    ].join("\n");
  }, [folder]);

  const attachmentPaths = folder.files
    .filter((file) => isSourceFile(file) && !file.isBinary)
    .slice(0, 3)
    .map((file) => file.path);

  function run() {
    mutation.mutate({
      repositoryId,
      messages: [{ role: "user", content: prompt }],
      ...(attachmentPaths.length > 0 ? { filePaths: attachmentPaths } : {}),
    });
  }

  return (
    <div className="border-t border-border p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className={sectionHeadingClass}>
          <span className="text-accent-soft/60">{"// "}</span>AI folder explanation
        </h4>
        <button
          type="button"
          onClick={run}
          disabled={mutation.isPending}
          className={primaryButtonClass}
        >
          <Sparkles className="size-3.5" aria-hidden="true" />
          {mutation.isPending ? "Generating…" : "Explain folder"}
        </button>
      </div>
      <p className="mt-1.5 font-mono text-[10px] leading-5 text-muted">
        Sends the folder summary and up to 3 source files to the configured AI provider.
      </p>
      {mutation.isError || mutation.isPending || mutation.data ? (
        <div className="mt-3">
          <AiAnswer
            pending={mutation.isPending}
            error={mutation.isError ? mutation.error : null}
            content={mutation.data?.content}
            model={mutation.data?.model}
            usage={mutation.data?.usage}
            usedUserKey={mutation.data?.usedUserKey}
            onRetry={run}
            onOpenAiSettings={onOpenAiSettings}
          />
        </div>
      ) : null}
    </div>
  );
}

export function FolderExplorer({
  repositoryId,
  index,
  selectedFolder,
  onSelectFolder,
  onOpenFile,
  onOpenAiSettings,
}: FolderExplorerProps) {
  const [query, setQuery] = useState("");
  const [extension, setExtension] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState<FolderCategory | "all">("all");
  const importantFolders = useMemo(() => getImportantFolders(index, 6), [index]);

  useEffect(() => {
    if (!selectedFolder && importantFolders[0]) {
      onSelectFolder(importantFolders[0].path);
    }
  }, [importantFolders, onSelectFolder, selectedFolder]);

  const extensions = useMemo(() => {
    const values = new Set<string>();
    for (const file of index.files) {
      if (file.extension) {
        values.add(file.extension.toLowerCase());
      }
    }
    return Array.from(values).sort();
  }, [index.files]);

  const categories = useMemo(() => {
    const values = new Set<FolderCategory>();
    for (const folder of index.folders) {
      if (folder.path !== "" && folder.files.length > 0) {
        values.add(folder.category);
      }
    }
    return Array.from(values).sort((a, b) =>
      folderCategoryLabel(a).localeCompare(folderCategoryLabel(b)),
    );
  }, [index.folders]);

  const filtersActive =
    query.trim().length > 0 || extension !== "all" || categoryFilter !== "all";

  const filteredTree = useMemo(() => {
    if (!filtersActive) {
      return index.root;
    }

    const needle = query.trim().toLowerCase();

    return filterRepositoryTree(index.root, (node) => {
      if (node.type === "DIRECTORY") {
        if (categoryFilter !== "all") {
          const folderInfo = index.folderByPath.get(node.path);
          if (!folderInfo || folderInfo.category !== categoryFilter) {
            return false;
          }
          if (needle.length === 0 && extension === "all") {
            return true;
          }
        }
        // Only let a folder itself match a text search when no type filter is
        // active; otherwise the folder is kept only as an ancestor of a
        // matching file.
        return (
          extension === "all" &&
          needle.length > 0 &&
          (node.path.toLowerCase().includes(needle) ||
            node.name.toLowerCase().includes(needle))
        );
      }

      if (categoryFilter !== "all") {
        const parentCategory = index.folderByPath.get(dirname(node.path))?.category;
        if (parentCategory !== categoryFilter) {
          return false;
        }
      }

      if (extension !== "all" && node.extension?.toLowerCase() !== extension) {
        return false;
      }

      if (needle.length > 0) {
        return (
          node.path.toLowerCase().includes(needle) ||
          node.name.toLowerCase().includes(needle)
        );
      }

      return true;
    });
  }, [categoryFilter, extension, filtersActive, index.folderByPath, index.root, query]);

  const folder = selectedFolder !== null ? index.folderByPath.get(selectedFolder) : undefined;
  const relatedFolders = useMemo(() => {
    if (!folder) {
      return [];
    }
    const parent = folder.path ? dirname(folder.path) : "";
    return index.folders
      .filter(
        (candidate) =>
          candidate.path !== "" &&
          candidate.path !== folder.path &&
          candidate.files.length > 0 &&
          (candidate.category === folder.category ||
            (parent !== "" && dirname(candidate.path) === parent)),
      )
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);
  }, [folder, index.folders]);
  const highlightedPaths = useMemo(() => {
    const paths = new Set<string>();
    for (const entry of index.files) {
      if (
        /(^|\/)(?:main|index|app|server|layout|page|manage)\.(?:[cm]?[jt]sx?|py|go|rs)$/i.test(
          entry.path,
        ) ||
        /(^|\/)(?:package\.json|tsconfig\.json|Dockerfile|schema\.prisma)$/i.test(entry.path)
      ) {
        paths.add(entry.path);
      }
    }
    return paths;
  }, [index.files]);

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className={`${panelClass} flex min-h-0 flex-col overflow-hidden`}>
        <div className="space-y-3 border-b border-border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={sectionHeadingClass}>
              <span className="text-accent-soft/60">{"// "}</span>Folder & file tree
            </h3>
            <span className="font-mono text-[9px] text-muted">
              {index.files.length} files · {index.folders.length} folders
            </span>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search files and folders…"
                aria-label="Search files and folders"
                className={`${inputClass} pl-8`}
              />
            </div>
            <select
              value={extension}
              onChange={(event) => setExtension(event.target.value)}
              aria-label="Filter tree by extension"
              className={selectClass}
            >
              <option value="all">All types</option>
              {extensions.map((value) => (
                <option key={value} value={value}>
                  .{value}
                </option>
              ))}
            </select>
            <select
              value={categoryFilter}
              onChange={(event) =>
                setCategoryFilter(event.target.value as FolderCategory | "all")
              }
              aria-label="Filter tree by folder category"
              className={selectClass}
            >
              <option value="all">All categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {folderCategoryLabel(cat)}
                </option>
              ))}
            </select>
          </div>

          {importantFolders.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              <span className="font-mono text-[9px] text-muted">important:</span>
              {importantFolders.map((important) => (
                <button
                  key={important.path}
                  type="button"
                  onClick={() => onSelectFolder(important.path)}
                  className={`${badgeClass} transition-colors hover:border-accent/50 hover:text-foreground ${
                    selectedFolder === important.path ? "border-accent/60 text-foreground" : ""
                  }`}
                >
                  {important.path}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {filteredTree ? (
          <ExplorerTree
            root={filteredTree}
            selectedFolder={selectedFolder}
            expandAll={filtersActive}
            highlightedPaths={highlightedPaths}
            onSelectFile={onOpenFile}
            onSelectFolder={onSelectFolder}
            emptyMessage="No files match the current filter."
          />
        ) : (
          <p className="p-4 font-mono text-[11px] text-muted">
            No files match the current search or extension filter.
          </p>
        )}
      </section>

      <section className={`${panelClass} overflow-hidden`}>
        {folder ? (
          <>
            <div className="border-b border-border p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="flex items-center gap-2 font-mono text-sm font-semibold text-foreground">
                    <Folder className="size-4 shrink-0 text-muted" aria-hidden="true" />
                    <span className="truncate">{folder.path || "(repository root)"}</span>
                  </h3>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className={badgeClass}>{folderCategoryLabel(folder.category)}</span>
                    <span className={badgeClass}>
                      {folder.files.length} {folder.files.length === 1 ? "file" : "files"}
                    </span>
                    <span className={badgeClass}>{folder.subfolders.length} subfolders</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenFile(folder.directFiles[0]?.path ?? folder.files[0]?.path ?? "")}
                  disabled={folder.files.length === 0}
                  className={subtleButtonClass}
                >
                  Open first file
                </button>
              </div>
              <p className="mt-2 font-mono text-[10px] leading-5 text-muted">
                Category and importance are inferred from folder names, file types, and the stored
                tree. Verify before relying on them.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-px border-b border-border bg-border">
              <div className="bg-background p-3">
                <p className="font-mono text-[9px] tracking-wide text-muted uppercase">Direct files</p>
                <p className="mt-1 font-mono text-sm text-foreground">{folder.directFiles.length}</p>
              </div>
              <div className="bg-background p-3">
                <p className="font-mono text-[9px] tracking-wide text-muted uppercase">Languages</p>
                <p className="mt-1 font-mono text-sm text-foreground">
                  {folder.languageStats.length}
                </p>
              </div>
            </div>

            <div className="scrollbar-thin max-h-[420px] space-y-5 overflow-auto p-4">
              <div>
                <h4 className={sectionHeadingClass}>Languages</h4>
                {folder.languageStats.length === 0 ? (
                  <p className="mt-2 font-mono text-[10px] text-muted">No files in this folder.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {folder.languageStats.slice(0, 10).map((stat) => (
                      <li
                        key={stat.language}
                        className="flex items-center justify-between gap-3 border-b border-border/50 pb-1.5 last:border-0"
                      >
                        <span className="truncate font-mono text-[11px] text-foreground">
                          {stat.language}
                        </span>
                        <span className="shrink-0 font-mono text-[9px] text-muted">
                          {stat.files} files · {formatBytes(stat.bytes)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h4 className={sectionHeadingClass}>File types</h4>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {folder.extensionStats.slice(0, 14).map((stat) => (
                    <span key={stat.extension} className={badgeClass}>
                      .{stat.extension} · {stat.files}
                    </span>
                  ))}
                  {folder.extensionStats.length === 0 ? (
                    <span className="font-mono text-[10px] text-muted">None</span>
                  ) : null}
                </div>
              </div>

              {folder.subfolders.length > 0 ? (
                <div>
                  <h4 className={sectionHeadingClass}>Subfolders</h4>
                  <ul className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
                    {folder.subfolders.slice(0, 24).map((subfolder) => (
                      <li key={subfolder}>
                        <button
                          type="button"
                          onClick={() => onSelectFolder(subfolder)}
                          className="w-full truncate rounded border border-border bg-background px-2 py-1 text-left font-mono text-[10px] text-muted transition-colors hover:border-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                        >
                          {subfolder.split("/").pop()}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {relatedFolders.length > 0 ? (
                <div>
                  <h4 className={sectionHeadingClass}>Related folders</h4>
                  <p className="mt-1 font-mono text-[9.5px] text-muted">
                    Folders in the same layer or parent directory.
                  </p>
                  <ul className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
                    {relatedFolders.map((related) => (
                      <li key={related.path}>
                        <button
                          type="button"
                          onClick={() => onSelectFolder(related.path)}
                          className="flex w-full items-center justify-between gap-2 rounded border border-border bg-background px-2 py-1 text-left font-mono text-[10px] text-muted transition-colors hover:border-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                        >
                          <span className="truncate">{related.path}</span>
                          <span className="shrink-0 text-[8.5px] text-muted/70">
                            {folderCategoryLabel(related.category)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div>
                <h4 className={sectionHeadingClass}>Direct files</h4>
                {folder.directFiles.length === 0 ? (
                  <p className="mt-2 font-mono text-[10px] text-muted">
                    This folder contains only subfolders.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-0.5">
                    {folder.directFiles.slice(0, 80).map((file) => (
                      <li key={file.path}>
                        <button
                          type="button"
                          onClick={() => onOpenFile(file.path)}
                          className="flex w-full items-center gap-2 rounded px-2 py-1 text-left font-mono text-[10px] text-muted transition-colors hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                        >
                          <span className="truncate">{file.name}</span>
                          {file.language ? (
                            <span className="ml-auto shrink-0 text-[9px]">{file.language}</span>
                          ) : null}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <FolderExplanation
              key={folder.path}
              repositoryId={repositoryId}
              folder={folder}
              onOpenAiSettings={onOpenAiSettings}
            />
          </>
        ) : (
          <div className="flex min-h-64 flex-col items-center justify-center gap-2 p-8 text-center">
            <Loader2 className="size-4 animate-spin text-muted" aria-hidden="true" />
            <p className="font-mono text-[11px] text-muted">Loading folder details…</p>
          </div>
        )}
      </section>
    </div>
  );
}
