"use client";

import Link from "next/link";
import {
  BookOpen,
  FolderTree,
  Layers,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { useState } from "react";
import { toApiError } from "@/lib/api/client";
import type { RepositoryOverview } from "@/lib/api/types";
import { useImportRepository } from "@/lib/hooks/use-repositories";

interface QuickActionsProps {
  overview: RepositoryOverview;
}

const outlineButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 py-2.5 text-sm font-medium text-foreground transition-colors hover:border-accent/40 hover:bg-surface focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none";

export function QuickActions({ overview }: QuickActionsProps) {
  const [message, setMessage] = useState<string | null>(null);
  const importMutation = useImportRepository();
  const pending = importMutation.isPending;
  const error = importMutation.isError ? toApiError(importMutation.error) : null;

  function handleRunAnalysis() {
    setMessage(null);
    importMutation.mutate(overview.url, {
      onSuccess: (result) => {
        setMessage(
          result.reusedRepository
            ? "Analysis completed using the existing repository record."
            : "Repository imported and analyzed.",
        );
      },
    });
  }

  function handleExploreTechStack() {
    document
      .getElementById("tech-stack")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <section className="rounded-xl border border-border/80 bg-surface/80 p-5 shadow-[0_12px_35px_rgba(0,0,0,0.12)]">
      <h3 className="font-mono text-[10px] font-semibold tracking-[0.12em] text-muted uppercase">
        <span className="text-accent-soft/60">{"// "}</span>Quick Actions
      </h3>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={handleRunAnalysis}
          disabled={pending}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2.5 text-sm font-semibold text-accent-foreground transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
        >
          {pending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="size-4" aria-hidden="true" />
          )}
          {pending ? "Analyzing…" : "Run Analysis"}
        </button>

        <Link href="/visualize" className={outlineButtonClass}>
          <FolderTree className="size-4" aria-hidden="true" />
          View Details
        </Link>

        <button
          type="button"
          onClick={handleExploreTechStack}
          className={outlineButtonClass}
        >
          <Layers className="size-4" aria-hidden="true" />
          Explore Tech Stack
        </button>

        <Link href="/contribution" className={outlineButtonClass}>
          <BookOpen className="size-4" aria-hidden="true" />
          Read Guide
        </Link>
      </div>

      {pending ? (
        <p
          className="mt-3 flex items-center gap-2 font-mono text-[11px] text-muted"
          role="status"
          aria-live="polite"
        >
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          Re-importing the repository and running a fresh analysis…
        </p>
      ) : null}

      {message ? (
        <p
          className="mt-3 border border-border bg-background px-3 py-2 font-mono text-[11px] text-foreground"
          role="status"
          aria-live="polite"
        >
          {message}
        </p>
      ) : null}

      {error ? (
        <p
          className="mt-3 border border-red-500/30 bg-red-500/5 px-3 py-2 font-mono text-[11px] text-red-300"
          role="alert"
        >
          {error.message}
        </p>
      ) : null}
    </section>
  );
}
