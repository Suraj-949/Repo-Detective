const STATUS_STYLES: Record<string, string> = {
  COMPLETED: "border-accent/50 bg-accent/[0.16] text-foreground",
  PROCESSING: "border-amber-500/30 bg-amber-500/5 text-amber-300",
  PENDING: "border-border bg-background text-muted",
  FAILED: "border-red-500/30 bg-red-500/5 text-red-300",
};

const DOT_STYLES: Record<string, string> = {
  COMPLETED: "bg-accent",
  PROCESSING: "bg-amber-400",
  PENDING: "bg-zinc-500",
  FAILED: "bg-red-400",
};

export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toUpperCase();
  const style = STATUS_STYLES[normalized] ?? "border-border bg-background text-muted";
  const dot = DOT_STYLES[normalized] ?? "bg-zinc-500";

  return (
    <span
      className={`inline-flex items-center gap-1.5 border px-2 py-0.5 font-mono text-[10px] font-medium tracking-wide ${style}`}
    >
      <span className={`size-1.5 rounded-full ${dot}`} aria-hidden="true" />
      {normalized.toLowerCase()}
    </span>
  );
}
