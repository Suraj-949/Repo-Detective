import { Loader2 } from "lucide-react";

interface LoadingStateProps {
  label?: string;
  compact?: boolean;
}

export function LoadingState({
  label = "Loading…",
  compact = false,
}: LoadingStateProps) {
  return (
    <div
      className={
        compact
          ? "flex items-center gap-2 text-sm text-muted"
          : "flex min-h-40 flex-col items-center justify-center gap-3 border border-border bg-surface p-8 text-center"
      }
      role="status"
      aria-live="polite"
    >
      <Loader2 className="size-5 animate-spin text-muted" aria-hidden="true" />
      <p className={compact ? "font-mono text-[12px] text-muted" : "font-mono text-[12px] text-muted"}>{label}</p>
    </div>
  );
}
