"use client";

import { FileCode2, FileImage, Search } from "lucide-react";
import { useMemo, useState } from "react";
import type { ExploreFile } from "@/lib/explore/analysis";
import { formatBytes } from "@/lib/format";
import { inputClass, selectClass } from "./ui";

interface FilePickerProps {
  files: ExploreFile[];
  selectedPath: string | null;
  highlightedPaths?: Set<string>;
  onSelect: (path: string) => void;
  searchPlaceholder?: string;
  limit?: number;
}

export function FilePicker({
  files,
  selectedPath,
  highlightedPaths,
  onSelect,
  searchPlaceholder = "Search files by path…",
  limit = 250,
}: FilePickerProps) {
  const [query, setQuery] = useState("");
  const [extension, setExtension] = useState("all");

  const extensions = useMemo(() => {
    const values = new Set<string>();
    for (const file of files) {
      if (file.extension) {
        values.add(file.extension.toLowerCase());
      }
    }
    return Array.from(values).sort();
  }, [files]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();

    return files
      .filter((file) => {
        if (extension !== "all" && file.extension?.toLowerCase() !== extension) {
          return false;
        }
        if (needle.length > 0 && !file.path.toLowerCase().includes(needle)) {
          return false;
        }
        return true;
      })
      .slice(0, limit);
  }, [extension, files, limit, query]);

  return (
    <div className="flex min-h-0 flex-col">
      <div className="space-y-2 border-b border-border p-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className={`${inputClass} pl-8`}
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <select
            value={extension}
            onChange={(event) => setExtension(event.target.value)}
            aria-label="Filter files by extension"
            className={selectClass}
          >
            <option value="all">All extensions</option>
            {extensions.map((value) => (
              <option key={value} value={value}>
                .{value}
              </option>
            ))}
          </select>
          <span className="text-xs text-muted tabular-nums">
            {filtered.length} shown{filtered.length === limit ? "+" : ""}
          </span>
        </div>
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-auto p-1.5">
        {filtered.length === 0 ? (
          <p className="p-3 text-xs text-muted">
            No files match this filter.
          </p>
        ) : (
          <ul className="space-y-0.5">
            {filtered.map((file) => {
              const selected = file.path === selectedPath;
              const highlighted = highlightedPaths?.has(file.path);

              return (
                <li key={file.path}>
                  <button
                    type="button"
                    onClick={() => onSelect(file.path)}
                    aria-current={selected ? "true" : undefined}
                    className={`flex w-full items-start gap-2 rounded px-2 py-1.5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none ${
                      selected
                        ? "bg-accent/[0.14] text-foreground"
                        : "text-muted hover:bg-background hover:text-foreground"
                    }`}
                  >
                    {file.isBinary ? (
                      <FileImage className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden="true" />
                    ) : (
                      <FileCode2 className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden="true" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate font-mono text-[11px]">{file.name}</span>
                        {highlighted ? (
                          <span className="shrink-0 border border-accent/40 bg-accent/10 px-1 font-mono text-[8px] tracking-wide text-accent-soft uppercase">
                            key
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 flex items-center gap-2 font-mono text-[9px] text-muted">
                        <span className="truncate">{file.path}</span>
                        {file.size !== null ? <span className="shrink-0">{formatBytes(file.size)}</span> : null}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
