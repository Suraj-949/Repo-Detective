"use client";

import {
  BrainCircuit,
  FileCode2,
  FolderTree,
  GraduationCap,
  LayoutDashboard,
  Network,
  Waypoints,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type ExploreSection =
  | "overview"
  | "folders"
  | "architecture"
  | "files"
  | "tracing"
  | "intelligence"
  | "onboarding";

interface SectionDefinition {
  id: ExploreSection;
  label: string;
  shortLabel: string;
  description: string;
  icon: LucideIcon;
}

export const EXPLORE_SECTIONS: SectionDefinition[] = [
  {
    id: "overview",
    label: "Repository Overview",
    shortLabel: "Overview",
    description: "What the project does, what it uses, and what needs attention.",
    icon: LayoutDashboard,
  },
  {
    id: "folders",
    label: "Folder Explorer",
    shortLabel: "Folders",
    description: "Browse the tree, search files, and understand folder responsibilities.",
    icon: FolderTree,
  },
  {
    id: "architecture",
    label: "System Architecture",
    shortLabel: "Architecture",
    description: "See how the major layers and modules fit together.",
    icon: Network,
  },
  {
    id: "files",
    label: "File Explorer",
    shortLabel: "Files",
    description: "Read source and get a line-aware explanation of a selected file.",
    icon: FileCode2,
  },
  {
    id: "tracing",
    label: "Feature & API Tracing",
    shortLabel: "Tracing",
    description: "Trace a feature end-to-end and inspect detected API endpoints.",
    icon: Waypoints,
  },
  {
    id: "intelligence",
    label: "Code Intelligence",
    shortLabel: "Intelligence",
    description: "Find where to change code, assess impact, and surface risk signals.",
    icon: BrainCircuit,
  },
  {
    id: "onboarding",
    label: "Learning & Onboarding",
    shortLabel: "Onboarding",
    description: "Follow a learning path, glossary, challenges, and contribution guide.",
    icon: GraduationCap,
  },
];

interface ExplorerNavProps {
  active: ExploreSection;
  onChange: (section: ExploreSection) => void;
}

export function ExplorerNav({ active, onChange }: ExplorerNavProps) {
  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
      return;
    }

    event.preventDefault();
    const buttons = Array.from(
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
        '[role="tab"]',
      ) ?? [],
    );
    const currentIndex = buttons.indexOf(event.currentTarget);
    if (currentIndex === -1) {
      return;
    }

    let nextIndex = currentIndex;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % buttons.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + buttons.length) % buttons.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = buttons.length - 1;
    }

    buttons[nextIndex]?.focus();
    const section = EXPLORE_SECTIONS[nextIndex];
    if (section) {
      onChange(section.id);
    }
  }

  return (
    <div className="scrollbar-thin overflow-x-auto px-1.5 py-1.5">
      <div role="tablist" aria-label="Code Explorer sections" className="flex min-w-max gap-1">
        {EXPLORE_SECTIONS.map((section) => {
          const Icon = section.icon;
          const selected = section.id === active;

          return (
            <button
              key={section.id}
              type="button"
              role="tab"
              id={`explore-tab-${section.id}`}
              aria-selected={selected}
              aria-controls="explore-panel"
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(section.id)}
              onKeyDown={handleKeyDown}
              className={`relative inline-flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-[13px] font-medium tracking-tight transition-all duration-200 ease-out hover:-translate-y-0.5 active:translate-y-0 focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none ${
                selected
                  ? "text-foreground after:absolute after:inset-x-3 after:bottom-0.5 after:h-[2px] after:rounded-full after:bg-foreground"
                  : "text-muted hover:bg-background/60 hover:text-foreground"
              }`}
            >
              <Icon className={`size-4 ${selected ? "text-foreground" : "text-muted"}`} aria-hidden="true" />
              {section.shortLabel}
            </button>
          );
        })}
      </div>
    </div>
  );
}
