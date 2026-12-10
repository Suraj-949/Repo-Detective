"use client";

import {
  ChevronDown,
  ExternalLink,
  Info,
  KeyRound,
  Loader2,
  LogOut,
  Server,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { GithubIcon } from "@/components/common/github-icon";
import { AiSettingsDialog } from "@/components/dashboard/ai-settings-dialog";
import { useAuth } from "@/lib/auth/auth-provider";
import { useHealth } from "@/lib/hooks/use-repositories";

function getAvatarBackgroundImage(value: string | null): string | undefined {
  if (!value) {
    return undefined;
  }

  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.hostname !== "avatars.githubusercontent.com") {
      return undefined;
    }

    return `url("${url.toString()}")`;
  } catch {
    return undefined;
  }
}

const menuItemClass =
  "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-muted transition-colors hover:bg-accent/[0.08] hover:text-foreground focus-visible:bg-accent/[0.08] focus-visible:text-foreground focus-visible:outline-none";

export function UserProfileMenu() {
  const [open, setOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const health = useHealth();
  const { user, status, error, signOut, clearError } = useAuth();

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
  const avatarBackground = getAvatarBackgroundImage(user?.avatarUrl ?? null);

  async function handleSignOut() {
    setSigningOut(true);
    clearError();
    try {
      await signOut();
      setOpen(false);
      router.replace("/login");
    } catch {
      // The provider exposes the error in the menu so the user can retry.
    } finally {
      setSigningOut(false);
    }
  }

  if (status === "unauthenticated" || !user) {
    return (
      <Link
        href="/login"
        className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-surface/60 px-4 text-xs font-medium text-foreground transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-white/20 hover:bg-surface active:translate-y-0 focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
      >
        <GithubIcon className="size-3.5" />
        Sign in
      </Link>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          clearError();
          setOpen((value) => !value);
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        disabled={status === "loading"}
        className="group flex items-center gap-2.5 rounded-full border border-white/[0.09] bg-background/60 py-1 pr-2.5 pl-1 text-sm text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-white/20 hover:bg-surface active:translate-y-0 focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none disabled:cursor-wait disabled:opacity-70"
      >
        <span className="relative flex size-8 shrink-0 items-center justify-center rounded-full border border-accent/30 bg-background">
          {avatarBackground ? (
            <span
              aria-hidden="true"
              className="size-full rounded-full bg-cover bg-center"
              style={{ backgroundImage: avatarBackground }}
            />
          ) : (
            <GithubIcon className="size-4 text-foreground" />
          )}
          <span
            className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-surface bg-accent"
            aria-hidden="true"
          />
        </span>

        <span className="hidden min-w-0 text-left sm:block">
          <span className="block max-w-[9rem] truncate text-[13px] leading-4 font-medium">
            {user.name || user.login}
          </span>
          <span className="mt-0.5 block max-w-[9rem] truncate font-mono text-[10px] leading-3 text-muted">
            @{user.login}
          </span>
        </span>

        <ChevronDown
          className={`size-3.5 shrink-0 text-muted transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="Account menu"
          className="absolute right-0 z-40 mt-2.5 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-border bg-sidebar shadow-[0_24px_70px_rgba(0,0,0,0.55)]"
        >
          <div className="flex items-center gap-3 border-b border-white/[0.06] bg-white/[0.02] p-4">
            <span className="relative flex size-10 shrink-0 items-center justify-center rounded-full border border-accent/30 bg-background">
              {avatarBackground ? (
                <span
                  aria-hidden="true"
                  className="size-full rounded-full bg-cover bg-center"
                  style={{ backgroundImage: avatarBackground }}
                />
              ) : (
                <GithubIcon className="size-5 text-foreground" />
              )}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-foreground">
                {user.name || user.login}
              </p>
              <p className="mt-0.5 truncate font-mono text-[10px] text-muted">
                @{user.login}
              </p>
            </div>
            <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full border border-accent bg-accent px-2 py-1 font-mono text-[10px] font-medium text-accent-foreground">
              <span className="size-1.5 rounded-full bg-accent-foreground/70" aria-hidden="true" />
              GitHub
            </span>
          </div>

          <div className="space-y-0.5 p-2">
            <a
              href={`https://github.com/${user.login}`}
              target="_blank"
              rel="noopener noreferrer"
              role="menuitem"
              className={menuItemClass}
            >
              <UserRound className="size-3.5" aria-hidden="true" />
              GitHub profile
              <ExternalLink className="ml-auto size-3 text-muted" aria-hidden="true" />
            </a>
            <a
              href="https://github.com/settings/installations"
              target="_blank"
              rel="noopener noreferrer"
              role="menuitem"
              className={menuItemClass}
            >
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              Manage repository access
              <ExternalLink className="ml-auto size-3 text-muted" aria-hidden="true" />
            </a>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                setAiOpen(true);
              }}
              className={menuItemClass}
            >
              <KeyRound className="size-3.5" aria-hidden="true" />
              AI settings
            </button>
          </div>

          <div className="border-t border-white/[0.06] p-2">
            <button
              type="button"
              role="menuitem"
              onClick={() => void handleSignOut()}
              disabled={signingOut}
              className={`${menuItemClass} disabled:cursor-wait disabled:opacity-60`}
            >
              {signingOut ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <LogOut className="size-3.5" aria-hidden="true" />
              )}
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>

          {error ? (
            <p
              className="mx-2 mb-2 rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-xs leading-5 text-red-300"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <div className="space-y-2.5 border-t border-white/[0.06] bg-white/[0.015] px-4 py-3">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-2 text-muted">
                <Server className="size-3.5" aria-hidden="true" />
                Backend API
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-muted">
                <span
                  className={`size-1.5 rounded-full ${
                    health.isLoading
                      ? "bg-zinc-500"
                      : connected
                        ? "bg-accent"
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

            <p className="flex items-start gap-2 font-mono text-[10px] leading-5 text-muted">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              Refresh sessions are stored in a secure, HttpOnly cookie.
            </p>
          </div>
        </div>
      ) : null}

      {aiOpen ? (
        <AiSettingsDialog open onClose={() => setAiOpen(false)} />
      ) : null}
    </div>
  );
}
