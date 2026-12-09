import type { DetectedTechnology, TechCategory } from "@/lib/api/types";
import { formatCategory } from "@/lib/format";

const CATEGORY_ORDER: TechCategory[] = [
  "framework",
  "runtime",
  "orm",
  "database",
  "library",
  "tooling",
  "testing",
  "styling",
  "cloud",
  "containerization",
  "ci",
];

interface TechStackProps {
  technologies: DetectedTechnology[];
}

export function TechStack({ technologies }: TechStackProps) {
  if (technologies.length === 0) {
    return (
      <p className="font-mono text-[12px] leading-6 text-muted">
        No technologies were detected for this repository.
      </p>
    );
  }

  const grouped = new Map<TechCategory, DetectedTechnology[]>();

  for (const technology of technologies) {
    const existing = grouped.get(technology.category) ?? [];
    existing.push(technology);
    grouped.set(technology.category, existing);
  }

  const orderedCategories = [
    ...CATEGORY_ORDER.filter((category) => grouped.has(category)),
    ...Array.from(grouped.keys()).filter(
      (category) => !CATEGORY_ORDER.includes(category),
    ),
  ];

  return (
    <div className="space-y-4">
      {orderedCategories.map((category) => {
        const items = grouped.get(category) ?? [];

        return (
          <div key={category}>
            <h4 className="font-mono text-[10px] font-semibold tracking-[0.12em] text-muted uppercase">
              {formatCategory(category)}
            </h4>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {items.map((technology) => (
                <li key={`${technology.category}-${technology.name}`}>
                  <span
                    title={
                      technology.evidence.length > 0
                        ? `Evidence: ${technology.evidence.join(", ")}`
                        : undefined
                    }
                    className="inline-flex items-center border border-border bg-background px-2 py-1 font-mono text-[11px] text-foreground transition-colors hover:border-accent/40 hover:text-accent-soft"
                  >
                    {technology.name}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
