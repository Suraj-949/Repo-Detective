"use client";

import { AlertTriangle, KeyRound, Loader2, RotateCw, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { toApiError } from "@/lib/api/client";
import type { AiCacheStatus, AiChatUsage } from "@/lib/api/types";
import { primaryButtonClass, secondaryButtonClass } from "./ui";

interface AiAnswerProps {
  content?: string | null;
  model?: string | null;
  usage?: AiChatUsage | null;
  usedUserKey?: boolean;
  cached?: boolean;
  cacheStatus?: AiCacheStatus;
  pending?: boolean;
  error?: unknown;
  onRetry?: () => void;
  onOpenAiSettings?: () => void;
  emptyLabel?: string;
}

function renderInline(text: string, prefix: string): ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);

  return parts.map((part, index) => {
    const key = `${prefix}-${index}`;

    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={key}
          className="rounded-md border border-border/80 bg-background px-1.5 py-0.5 font-mono text-xs text-accent-soft"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }

    return <span key={key}>{part}</span>;
  });
}

function renderTextBlock(text: string, keyPrefix: string): ReactNode[] {
  const lines = text.split(/\r?\n/);
  const nodes: ReactNode[] = [];
  let paragraph: string[] = [];
  let index = 0;

  function flushParagraph() {
    if (paragraph.length === 0) {
      return;
    }
    nodes.push(
      <p key={`${keyPrefix}-p-${index}`} className="leading-6">
        {renderInline(paragraph.join(" "), `${keyPrefix}-p-${index}`)}
      </p>,
    );
    paragraph = [];
    index += 1;
  }

  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();

    if (trimmed === "") {
      flushParagraph();
      index += 1;
      continue;
    }

    const heading = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      flushParagraph();
      const level = Math.min(4, heading[1].length);
      const className =
        level <= 2
          ? "mt-4 text-sm font-semibold text-foreground"
          : "mt-3 text-xs font-semibold tracking-wide text-foreground uppercase";
      nodes.push(
        <p key={`${keyPrefix}-h-${index}`} className={className}>
          {renderInline(heading[2], `${keyPrefix}-h-${index}`)}
        </p>,
      );
      index += 1;
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      flushParagraph();
      const items: string[] = [];
      while (index < lines.length && /^[-*]\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^[-*]\s+/, ""));
        index += 1;
      }
      nodes.push(
        <ul key={`${keyPrefix}-ul-${index}`} className="ml-4 list-disc space-y-1">
          {items.map((item, itemIndex) => (
            <li key={`${keyPrefix}-li-${index}-${itemIndex}`} className="leading-6">
              {renderInline(item, `${keyPrefix}-li-${index}-${itemIndex}`)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      flushParagraph();
      const items: string[] = [];
      while (index < lines.length && /^\d+\.\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^\d+\.\s+/, ""));
        index += 1;
      }
      nodes.push(
        <ol key={`${keyPrefix}-ol-${index}`} className="ml-4 list-decimal space-y-1">
          {items.map((item, itemIndex) => (
            <li key={`${keyPrefix}-oli-${index}-${itemIndex}`} className="leading-6">
              {renderInline(item, `${keyPrefix}-oli-${index}-${itemIndex}`)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    if (trimmed.startsWith("|")) {
      flushParagraph();
      const rows: string[] = [];
      while (index < lines.length && lines[index].trim().startsWith("|")) {
        rows.push(lines[index]);
        index += 1;
      }
      nodes.push(
        <div key={`${keyPrefix}-table-${index}`} className="overflow-x-auto">
          <pre className="scrollbar-thin border border-border bg-background p-3 font-mono text-[10.5px] leading-5 text-muted">
            {rows.join("\n")}
          </pre>
        </div>,
      );
      continue;
    }

    if (trimmed.startsWith(">")) {
      flushParagraph();
      nodes.push(
        <blockquote
          key={`${keyPrefix}-quote-${index}`}
          className="border-l-2 border-accent/60 pl-3 text-[13px] leading-6 text-muted"
        >
          {renderInline(trimmed.replace(/^>\s?/, ""), `${keyPrefix}-quote-${index}`)}
        </blockquote>,
      );
      index += 1;
      continue;
    }

    paragraph.push(trimmed);
    index += 1;
  }

  flushParagraph();
  return nodes;
}

export function AiMarkdown({ content }: { content: string }) {
  const chunks: ReactNode[] = [];
  const fencePattern = /```([a-zA-Z0-9_+#.-]*)\r?\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let chunkIndex = 0;

  while ((match = fencePattern.exec(content)) !== null) {
    if (match.index > lastIndex) {
      chunks.push(
        <div key={`text-${chunkIndex}`} className="space-y-2 text-[13.5px] leading-6 text-muted">
          {renderTextBlock(content.slice(lastIndex, match.index), `text-${chunkIndex}`)}
        </div>,
      );
      chunkIndex += 1;
    }

    chunks.push(
      <div key={`code-${chunkIndex}`} className="overflow-hidden rounded-lg border border-border/80 bg-background">
        {match[1] ? (
          <p className="border-b border-border/70 px-3 py-1.5 font-mono text-[11px] font-medium text-muted">
            {match[1]}
          </p>
        ) : null}
        <pre className="scrollbar-thin overflow-x-auto p-3.5 font-mono text-xs leading-5 text-foreground">
          {match[2].replace(/\s+$/, "")}
        </pre>
      </div>,
    );
    chunkIndex += 1;
    lastIndex = fencePattern.lastIndex;
  }

  if (lastIndex < content.length) {
    chunks.push(
      <div key={`text-${chunkIndex}`} className="space-y-2 text-[13.5px] leading-6 text-muted">
        {renderTextBlock(content.slice(lastIndex), `text-${chunkIndex}`)}
      </div>,
    );
  }

  return <div className="space-y-3">{chunks}</div>;
}

export function AiAnswer({
  content,
  model,
  usage,
  usedUserKey,
  cached,
  cacheStatus,
  pending,
  error,
  onRetry,
  onOpenAiSettings,
  emptyLabel = "The AI did not return a response.",
}: AiAnswerProps) {
  if (pending) {
    return (
      <div
        className="flex items-center gap-2.5 rounded-lg border border-border/80 bg-background/80 px-3.5 py-3 text-xs font-medium text-muted"
        role="status"
        aria-live="polite"
      >
        <Loader2 className="size-4 animate-spin text-accent-soft" aria-hidden="true" />
        Generating a grounded explanation…
      </div>
    );
  }

  if (error) {
    const apiError = toApiError(error);
    const needsKey =
      apiError.code === "AI_NOT_CONFIGURED" ||
      apiError.code === "OPENROUTER_KEY_INVALID" ||
      apiError.code === "AI_MODEL_OVERRIDE_REQUIRES_USER_KEY";

    return (
      <div
        className="space-y-3 rounded-lg border border-red-500/30 bg-red-500/5 p-3.5"
        role="alert"
      >
        <p className="flex items-start gap-2 text-xs leading-5 text-red-300">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {apiError.message}
        </p>
        <div className="flex flex-wrap gap-2">
          {needsKey && onOpenAiSettings ? (
            <button type="button" onClick={onOpenAiSettings} className={primaryButtonClass}>
              <KeyRound className="size-3.5" aria-hidden="true" />
              Open AI settings
            </button>
          ) : null}
          {onRetry ? (
            <button type="button" onClick={onRetry} className={secondaryButtonClass}>
              <RotateCw className="size-3.5" aria-hidden="true" />
              Try again
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  if (!content) {
    return (
      <p className="rounded-lg border border-dashed border-border px-3.5 py-3 text-xs text-muted">
        {emptyLabel}
      </p>
    );
  }

  const resolvedCacheStatus: AiCacheStatus =
    cacheStatus ?? (cached ? "hit" : "fresh");

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-border/70 bg-background/60 p-4">
        <AiMarkdown content={content} />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="size-3.5 text-accent-soft" aria-hidden="true" />
          AI interpretation — verify important claims against the source.
        </span>
        {resolvedCacheStatus === "hit" ? (
          <span className="inline-flex items-center gap-1 rounded border border-accent/40 bg-accent/[0.12] px-1.5 py-0.5 text-[11px] font-medium text-accent-soft">
            saved · no new AI call
          </span>
        ) : null}
        {resolvedCacheStatus === "fresh" ? (
          <span className="inline-flex items-center gap-1 rounded border border-border/80 bg-background px-1.5 py-0.5 text-[11px] font-medium text-muted">
            new response
          </span>
        ) : null}
        {resolvedCacheStatus === "regenerated" ? (
          <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-medium text-amber-200">
            regenerated · replaced older answer
          </span>
        ) : null}
        {model ? <span className="font-mono text-[11px]">model: {model}</span> : null}
        {usage?.totalTokens ? <span className="font-mono text-[11px]">{usage.totalTokens} tokens</span> : null}
        {typeof usedUserKey === "boolean" ? (
          <span>{usedUserKey ? "your key" : "server key"}</span>
        ) : null}
      </div>
    </div>
  );
}
