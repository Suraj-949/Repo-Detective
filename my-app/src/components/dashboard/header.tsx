"use client";

import { Menu } from "lucide-react";
import { Navigation } from "./navigation";
import { UserProfileMenu } from "./user-profile-menu";

interface HeaderProps {
  onOpenSidebar: () => void;
}

export function Header({ onOpenSidebar }: HeaderProps) {
  return (
    <header className="pointer-events-none sticky top-3 z-30 flex justify-center px-4 sm:px-6 lg:px-8">
      <div className="pointer-events-auto flex max-w-full flex-col items-center gap-1.5 rounded-md border border-white/10 bg-surface/85 px-2.5 py-2 shadow-[0_14px_40px_rgba(0,0,0,0.45)] ring-1 ring-white/[0.04] backdrop-blur-xl supports-[backdrop-filter]:bg-surface/75 md:flex-row md:gap-2 md:rounded-full md:px-3 md:py-1.5">
        <div className="flex w-full items-center justify-between gap-2 md:w-auto md:justify-center">
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label="Open repository sidebar"
            className="inline-flex size-9 items-center justify-center rounded-full border border-white/[0.08] bg-background/70 text-muted transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-white/20 hover:text-foreground active:translate-y-0 focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none lg:hidden"
          >
            <Menu className="size-4" aria-hidden="true" />
          </button>

          <Navigation className="hidden md:block" />

          <span
            className="mx-1 hidden h-5 w-px bg-white/10 md:block"
            aria-hidden="true"
          />

          <div className="shrink-0">
            <UserProfileMenu />
          </div>
        </div>

        <div className="w-full border-t border-white/[0.07] pt-1.5 md:hidden">
          <Navigation className="scrollbar-thin overflow-x-auto" />
        </div>
      </div>
    </header>
  );
}
