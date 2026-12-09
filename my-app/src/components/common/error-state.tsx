import { AlertTriangle, RotateCw } from "lucide-react";

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  compact?: boolean;
}

export function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
  retryLabel = "Try again",
  compact = false,
}: ErrorStateProps) {
  return (
    <div
      className={
        compact
          ? "flex flex-col gap-2 border border-red-500/30 bg-red-500/5 p-4"
          : "flex min-h-48 flex-col items-center justify-center gap-3 border border-red-500/30 bg-red-500/5 p-8 text-center"
      }
      role="alert"
    >
      <span className="flex size-10 items-center justify-center border border-red-500/30 bg-background">
        <AlertTriangle className="size-5 text-red-400" aria-hidden="true" />
      </span>
      <div className="space-y-1">
        <h3 className="text-sm font-medium text-foreground">{title}</h3>
        <p className="max-w-md font-mono text-[12px] leading-6 tracking-[0.01em] text-muted">
          {message}
        </p>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 border border-border bg-background px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
        >
          <RotateCw className="size-4" aria-hidden="true" />
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}
