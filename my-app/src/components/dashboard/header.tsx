"use client";

import { Menu } from "lucide-react";
import { Navigation } from "./navigation";
import { UserProfileMenu } from "./user-profile-menu";

interface HeaderProps {
  onOpenSidebar: () => void;
}

export function Header({ onOpenSidebar }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-background/80 shadow-[0_1px_0_rgba(255,255,255,0.02)] backdrop-blur-xl">
      <div className="flex h-[68px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label="Open repository sidebar"
            className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-surface/80 text-muted transition-colors hover:border-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none lg:hidden"
          >
            <Menu className="size-4" aria-hidden="true" />
          </button>
          <Navigation className="hidden md:block" />
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <UserProfileMenu />
        </div>
      </div>

      <div className="border-t border-white/[0.06] md:hidden">
        <Navigation className="scrollbar-thin overflow-x-auto px-2 py-1.5" />
      </div>
    </header>
  );
}
