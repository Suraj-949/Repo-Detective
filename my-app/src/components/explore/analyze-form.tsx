"use client";

import { Loader2, Play } from "lucide-react";
import { useState } from "react";
import { GithubIcon } from "@/components/common/github-icon";
import { toApiError } from "@/lib/api/client";
import { useImportRepository } from "@/lib/hooks/use-repositories";
import { useRepositoryStore } from "@/lib/store/repository-store";

export function AnalyzeForm({ onImported }: { onImported?: () => void }) {
  const [url, setUrl] = useState("");
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const importMutation = useImportRepository();
  const setSelectedRepositoryId = useRepositoryStore(
    (state) => state.setSelectedRepositoryId,
  );

  const error = importMutation.isError ? toApiError(importMutation.error) : null;
  const pending = importMutation.isPending;

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = url.trim();

    if (!trimmed) {
      return;
    }

    setSuccessMessage(null);
    importMutation.mutate(trimmed, {
      onSuccess: (result) => {
        setSelectedRepositoryId(result.repository.id);
        setUrl("");
        setSuccessMessage(
          `${result.repository.fullName} analyzed successfully${
            result.reusedRepository ? " (existing repository reused)" : ""
          }.`,
        );
        onImported?.();
      },
    });
  }

  return (
    <section className="rounded-xl border border-border/90 bg-surface/70 p-3.5 shadow-[0_12px_35px_rgba(0,0,0,0.16)]">
      <form onSubmit={handleSubmit} className="space-y-2.5">
        <label
          htmlFor="repository-url"
          className="block font-mono text-[10px] font-semibold tracking-[0.12em] text-muted uppercase"
        >
          <span className="text-accent-soft/60">{"// "}</span>Add a repository
        </label>
        <div className="flex flex-col gap-2">
          <div className="relative flex-1">
            <GithubIcon
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted/80"
            />
            <input
              id="repository-url"
              name="repository-url"
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                setSuccessMessage(null);
                if (importMutation.isError) {
                  importMutation.reset();
                }
              }}
              placeholder="https://github.com/owner/repo"
              disabled={pending}
              className="w-full rounded-lg border border-border bg-background/80 py-2.5 pr-3 pl-9 font-mono text-[11px] text-foreground placeholder:text-muted/65 transition focus:border-accent/60 focus:ring-1 focus:ring-accent/30 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            />
          </div>
          <button
            type="submit"
            disabled={pending || url.trim().length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-xs font-semibold text-accent-foreground transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="size-4" aria-hidden="true" />
            )}
            {pending ? "Analyzing…" : "Analyze"}
          </button>
        </div>
      </form>

      <div className="mt-2.5 space-y-2">
        <p className="font-mono text-[10px] leading-4 text-muted">
          Analyze a GitHub repository you can access.
        </p>

        {pending ? (
          <p
            className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 font-mono text-[10px] text-muted"
            role="status"
            aria-live="polite"
          >
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            Fetching metadata, tree and manifests, then detecting technologies…
          </p>
        ) : null}

        {successMessage ? (
          <p
            className="rounded-lg border border-border bg-background px-3 py-2 font-mono text-[10px] text-foreground"
            role="status"
            aria-live="polite"
          >
            {successMessage}
          </p>
        ) : null}

        {error ? (
          <p
            className="rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 font-mono text-[10px] text-red-300"
            role="alert"
          >
            {error.message}
          </p>
        ) : null}
      </div>
    </section>
  );
}
