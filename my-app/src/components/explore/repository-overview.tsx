import {
  Clock,
  ExternalLink,
  Files,
  GitBranch,
  GitFork,
  Loader2,
  ShieldAlert,
  Star,
} from "lucide-react";
import { GithubIcon } from "@/components/common/github-icon";
import type { RepositoryOverview as RepositoryOverviewType } from "@/lib/api/types";
import {
  formatDateTime,
  formatNumber,
  formatRelativeTime,
} from "@/lib/format";
import { StatusBadge } from "@/components/common/status-badge";

interface RepositoryOverviewProps {
  overview: RepositoryOverviewType;
}

function Stat({
  label,
  value,
  title,
  icon: Icon,
}: {
  label: string;
  value: string;
  title?: string;
  icon: typeof Star;
}) {
  return (
    <div className="bg-surface/75 p-4">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
        <Icon className="size-3.5" aria-hidden="true" />
        {label}
      </p>
      <p
        className="mt-1.5 text-base font-semibold tracking-tight text-foreground tabular-nums"
        title={title}
      >
        {value}
      </p>
    </div>
  );
}

export function RepositoryOverview({ overview }: RepositoryOverviewProps) {
  const failed = overview.latestAnalysisStatus === "FAILED";
  const inProgress =
    overview.latestAnalysisStatus === "PENDING" ||
    overview.latestAnalysisStatus === "PROCESSING";

  return (
    <section
      aria-labelledby="repository-overview-heading"
      className="overflow-hidden rounded-xl border border-border/80 bg-surface/80 shadow-[0_18px_48px_rgba(0,0,0,0.13)]"
    >
      <div className="border-b border-border/80 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-background">
              <GithubIcon className="size-5 text-muted" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2
                  id="repository-overview-heading"
                  className="truncate text-lg font-semibold tracking-tight text-foreground"
                >
                  {overview.name}
                </h2>
                <a
                  href={overview.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${overview.fullName} on GitHub`}
                  className="text-muted transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                >
                  <ExternalLink className="size-4" aria-hidden="true" />
                </a>
              </div>
              <p className="mt-0.5 truncate font-mono text-xs text-muted">
                {overview.fullName}
              </p>
            </div>
          </div>
          <StatusBadge status={overview.latestAnalysisStatus} />
        </div>

        <p className="mt-3 text-sm leading-relaxed text-muted">
          {overview.description ?? "No description provided."}
        </p>

        <dl className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted">
          <div className="flex items-center gap-1.5">
            <dt className="sr-only">Owner</dt>
            <dd>Owner: {overview.owner}</dd>
          </div>
          <div className="flex items-center gap-1.5">
            <GitBranch className="size-3.5" aria-hidden="true" />
            <dt className="sr-only">Default branch</dt>
            <dd>{overview.defaultBranch ?? "unknown branch"}</dd>
          </div>
          <div className="flex items-center gap-1.5">
            <dt className="sr-only">Visibility</dt>
            <dd className="capitalize">{overview.visibility.toLowerCase()}</dd>
          </div>
          {overview.primaryLanguage ? (
            <div className="flex items-center gap-1.5">
              <dt className="sr-only">Primary language</dt>
              <dd>{overview.primaryLanguage}</dd>
            </div>
          ) : null}
        </dl>
      </div>

      <div className="grid grid-cols-2 gap-px border-b border-border bg-border sm:grid-cols-4">
        <Stat
          label="Stars"
          value={formatNumber(overview.stars)}
          icon={Star}
        />
        <Stat
          label="Forks"
          value={formatNumber(overview.forks)}
          icon={GitFork}
        />
        <Stat
          label="Files"
          value={formatNumber(overview.fileCount)}
          icon={Files}
        />
        <Stat
          label="Last commit"
          value={
            overview.lastCommit?.committedAt
              ? formatRelativeTime(overview.lastCommit.committedAt)
              : "unknown"
          }
          title={
            overview.lastCommit
              ? [
                  overview.lastCommit.message ?? "No commit message",
                  overview.lastCommit.author ? `by ${overview.lastCommit.author}` : null,
                  overview.lastCommit.sha.slice(0, 7),
                  overview.lastCommit.committedAt
                    ? formatDateTime(overview.lastCommit.committedAt)
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "No commit metadata has been recorded for this repository yet."
          }
          icon={Clock}
        />
      </div>

      {inProgress ? (
        <div className="border-b border-border bg-background p-4">
          <p
            className="flex items-start gap-2 font-mono text-[11px] leading-5 text-muted"
            role="status"
            aria-live="polite"
          >
            <Loader2
              className="mt-0.5 size-3.5 shrink-0 animate-spin"
              aria-hidden="true"
            />
            <span>
              An analysis is in progress. This card refreshes automatically until
              it completes.
            </span>
          </p>
        </div>
      ) : null}

      {failed ? (
        <div className="border-b border-border bg-red-500/5 p-4">
          <p className="flex items-start gap-2 font-mono text-[11px] leading-5 text-red-300">
            <ShieldAlert
              className="mt-0.5 size-3.5 shrink-0"
              aria-hidden="true"
            />
            <span>
              The latest analysis failed
              {overview.latestAnalysis?.errorMessage
                ? `: ${overview.latestAnalysis.errorMessage}`
                : "."}
            </span>
          </p>
        </div>
      ) : null}

      {overview.lastCommit ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border/70 px-5 py-3 text-xs text-muted sm:px-6">
          <GitBranch className="size-3.5 shrink-0 text-accent-soft" aria-hidden="true" />
          <span className="min-w-0 truncate text-foreground">
            {overview.lastCommit.message ?? "No commit message"}
          </span>
          {overview.lastCommit.author ? (
            <span className="text-muted">by {overview.lastCommit.author}</span>
          ) : null}
          <span className="font-mono text-[11px] text-muted/80">
            {overview.lastCommit.sha.slice(0, 7)}
          </span>
        </div>
      ) : null}
    </section>
  );
}
