"use client";

import { Sparkles } from "lucide-react";
import { useEffect, useRef } from "react";
import { useAiChat } from "@/lib/hooks/use-ai";
import { buildTaskCacheKey } from "@/lib/explore/cache-key";
import { AiAnswer } from "./ai-answer";
import { panelClass, primaryButtonClass, sectionHeadingClass } from "./ui";

interface AiTaskCardProps {
  repositoryId: string;
  title: string;
  description: string;
  actionLabel: string;
  prompt: string | null;
  filePaths?: string[];
  onOpenAiSettings?: () => void;
  disabled?: boolean;
  autoRun?: boolean;
  compact?: boolean;
}

export function AiTaskCard({
  repositoryId,
  title,
  description,
  actionLabel,
  prompt,
  filePaths,
  onOpenAiSettings,
  disabled = false,
  autoRun = false,
  compact = false,
}: AiTaskCardProps) {
  const mutation = useAiChat();
  const autoRunRef = useRef(false);
  const cacheKey = prompt
    ? buildTaskCacheKey(title, prompt, filePaths ?? [])
    : undefined;

  function run() {
    if (!prompt || mutation.isPending) {
      return;
    }

    mutation.mutate({
      repositoryId,
      messages: [{ role: "user", content: prompt }],
      ...(filePaths && filePaths.length > 0 ? { filePaths } : {}),
      cacheKey,
    });
  }

  useEffect(() => {
    if (!autoRun || autoRunRef.current || !prompt || disabled) {
      return;
    }
    autoRunRef.current = true;
    mutation.mutate({
      repositoryId,
      messages: [{ role: "user", content: prompt }],
      ...(filePaths && filePaths.length > 0 ? { filePaths } : {}),
      cacheKey,
    });
    // The initial prompt is intentionally only auto-run once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section
      className={
        compact
          ? "rounded-xl border border-border/70 bg-background/50 p-4"
          : `${panelClass} p-5 sm:p-6`
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className={sectionHeadingClass}>{title}</h3>
          <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-muted">
            {description}
          </p>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={disabled || !prompt || mutation.isPending}
          className={primaryButtonClass}
        >
          <Sparkles className="size-3.5" aria-hidden="true" />
          {mutation.isPending ? "Generating…" : actionLabel}
        </button>
      </div>

      {mutation.isError || mutation.isPending || mutation.data ? (
        <div className="mt-3">
          <AiAnswer
            pending={mutation.isPending}
            error={mutation.isError ? mutation.error : null}
            content={mutation.data?.content}
            model={mutation.data?.model}
            usage={mutation.data?.usage}
            usedUserKey={mutation.data?.usedUserKey}
            cached={mutation.data?.cached}
            cacheStatus={mutation.data?.cacheStatus}
            onRetry={run}
            onOpenAiSettings={onOpenAiSettings}
          />
        </div>
      ) : null}
    </section>
  );
}
