"use client";

import { ChevronDown, CircleUserRound, Info, Server } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useHealth } from "@/lib/hooks/use-repositories";

export function UserProfileMenu() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const health = useHealth();

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const connected = health.data?.database === "connected";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex items-center gap-2 border border-border bg-surface px-2 py-1.5 text-sm text-foreground transition-colors hover:border-zinc-600 focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
      >
        <span className="flex size-7 items-center justify-center rounded-full border border-border bg-background">
          <CircleUserRound className="size-4 text-muted" aria-hidden="true" />
        </span>
        <span className="hidden text-left sm:block">
          <span className="block text-xs font-medium leading-4">Local session</span>
          <span className="block text-[11px] leading-4 text-muted">No sign-in</span>
        </span>
        <ChevronDown className="size-4 text-muted" aria-hidden="true" />
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="User menu"
          className="absolute right-0 z-40 mt-2 w-72 border border-border bg-surface p-3 shadow-xl shadow-black/40"
        >
          <div className="space-y-1 border-b border-border pb-3">
            <p className="text-sm font-medium text-foreground">Local workspace</p>
            <p className="text-xs leading-5 text-muted">
              Repo Detective is running without authentication. GitHub sign-in and
              user profiles are not implemented in the backend yet.
            </p>
          </div>

          <div className="space-y-2 pt-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-2 text-muted">
                <Server className="size-3.5" aria-hidden="true" />
                Backend API
              </span>
              <span className="inline-flex items-center gap-1.5 text-muted">
                <span
                  className={`size-1.5 rounded-full ${
                    health.isLoading
                      ? "bg-zinc-500"
                      : connected
                        ? "bg-zinc-400"
                        : "bg-red-400"
                  }`}
                  aria-hidden="true"
                />
                {health.isLoading
                  ? "Checking"
                  : connected
                    ? "Connected"
                    : "Unavailable"}
              </span>
            </div>

            <p className="flex items-start gap-2 text-xs leading-5 text-muted">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              Repositories shown in the sidebar are the ones imported into this
              local workspace.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
