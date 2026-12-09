import type { LanguageStat } from "@/lib/api/types";
import { formatBytes, formatPercentage } from "@/lib/format";

interface LanguageBreakdownProps {
  languages: LanguageStat[];
}

export function LanguageBreakdown({ languages }: LanguageBreakdownProps) {
  if (languages.length === 0) {
    return (
      <p className="font-mono text-[12px] leading-6 text-muted">
        No language statistics were detected for this repository.
      </p>
    );
  }

  return (
    <ul className="space-y-3.5">
      {languages.map((language) => {
        const width = Math.min(Math.max(language.percentage, 0), 100);

        return (
          <li key={language.language}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="truncate font-mono text-[13px] text-foreground">
                {language.language}
              </span>
              <span className="shrink-0 font-mono text-[11px] text-muted">
                {formatPercentage(language.percentage)}
              </span>
            </div>
            <div
              className="mt-1.5 h-1.5 w-full overflow-hidden bg-border/60"
              role="img"
              aria-label={`${language.language}: ${formatPercentage(language.percentage)} of repository bytes`}
            >
              <div
                className="h-full bg-accent"
                style={{ width: `${width}%` }}
              />
            </div>
            <p className="mt-1 font-mono text-[10px] text-muted">
              {language.files} {language.files === 1 ? "file" : "files"} ·{" "}
              {formatBytes(language.bytes)}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
