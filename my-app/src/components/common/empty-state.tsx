import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";

interface EmptyStateProps {
  title: string;
  description: string;
  icon?: LucideIcon;
  action?: React.ReactNode;
  compact?: boolean;
}

export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  action,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={
        compact
          ? "flex flex-col items-start gap-2 border border-dashed border-border p-4"
          : "flex min-h-56 flex-col items-center justify-center gap-3 border border-dashed border-border bg-surface p-8 text-center"
      }
    >
      <span className="flex size-10 items-center justify-center border border-border bg-background">
        <Icon className="size-5 text-muted" aria-hidden="true" />
      </span>
      <div className="space-y-1">
        <h3 className="text-sm font-medium text-foreground">{title}</h3>
        <p className="max-w-md font-mono text-[12px] leading-6 tracking-[0.01em] text-muted">
          {description}
        </p>
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}
