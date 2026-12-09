import type { LanguageStat } from "@/lib/api/types";
import { formatBytes } from "@/lib/format";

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
    <ul className="space-y-2.5">
      {languages.map((language) => (
        <li
          key={language.language}
          className="flex items-baseline justify-between gap-3 border-b border-border/50 pb-2.5 last:border-0 last:pb-0"
        >
          <span className="truncate font-mono text-[13px] text-foreground">
            {language.language}
          </span>
          <span className="shrink-0 font-mono text-[10px] text-muted">
            {language.files} {language.files === 1 ? "file" : "files"} ·{" "}
            {formatBytes(language.bytes)}
          </span>
        </li>
      ))}
    </ul>
  );
}
