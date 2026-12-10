"use client";

import { useState } from "react";
import { Header } from "./header";
import { RepositorySelectionSync } from "./repository-selection-sync";
import { Sidebar } from "./sidebar";

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);

  return (
    <div className="min-h-screen bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[60] focus:border focus:border-foreground focus:bg-background focus:px-3 focus:py-2 focus:text-sm"
      >
        Skip to content
      </a>

      <RepositorySelectionSync />
      <Sidebar
        mobileOpen={mobileSidebarOpen}
        onClose={() => setMobileSidebarOpen(false)}
        desktopOpen={desktopSidebarOpen}
        onToggleDesktop={() => setDesktopSidebarOpen((open) => !open)}
      />

      <div
        className={`transition-[padding] duration-200 ease-out ${
          desktopSidebarOpen ? "lg:pl-[320px]" : "lg:pl-0"
        }`}
      >
        <Header onOpenSidebar={() => setMobileSidebarOpen(true)} />
        <main
          id="main-content"
          className="mx-auto w-full max-w-[1480px] px-4 py-7 sm:px-7 lg:px-10 lg:py-10"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
