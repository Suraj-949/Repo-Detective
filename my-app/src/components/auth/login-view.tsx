"use client";

import {
  ArrowRight,
  CheckCircle2,
  FolderTree,
  Layers,
  Loader2,
  LockKeyhole,
  ScanSearch,
  ShieldCheck,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { GithubIcon } from "@/components/common/github-icon";
import { API_BASE_URL } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/auth-provider";
import { useHealth } from "@/lib/hooks/use-repositories";

const FEATURES = [
  {
    icon: Layers,
    title: "Tech stack detection",
    description: "See the frameworks, runtimes, ORMs and tooling a project actually uses.",
  },
  {
    icon: FolderTree,
    title: "Repository structure",
    description: "Browse the real file and directory tree captured during analysis.",
  },
  {
    icon: LockKeyhole,
    title: "Private repositories",
    description: "Grant read-only access through the GitHub App, repo by repo.",
  },
  {
    icon: ShieldCheck,
    title: "Secure sessions",
    description: "Short-lived access tokens with rotating, HttpOnly refresh sessions.",
  },
] as const;

export function LoginView() {
  const router = useRouter();
  const { status } = useAuth();
  const health = useHealth();

  useEffect(() => {
    if (status === "authenticated") {
      router.replace("/");
    }
  }, [status, router]);

  const checkingSession = status === "loading";
  const authenticated = status === "authenticated";
  const apiOnline = health.data?.database === "connected";
  const signInUrl = `${API_BASE_URL}/api/auth/github`;

  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_82%_-10%,rgba(255,255,255,0.035),transparent_38rem)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-white/[0.07]"
      />

      <div className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col px-5 py-5 sm:px-8 sm:py-7">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl border border-accent bg-accent shadow-[0_12px_32px_rgba(0,0,0,0.35)]">
              <ScanSearch className="size-5 text-accent-foreground" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-sm font-semibold tracking-tight text-foreground">
                Repo Detective
              </span>
              <span className="mt-0.5 block font-mono text-[9px] font-medium tracking-[0.18em] text-muted uppercase">
                Codebase intelligence
              </span>
            </span>
          </div>

          <span className="hidden items-center gap-2 rounded-full border border-accent/20 bg-accent/[0.05] px-3 py-1.5 font-mono text-[10px] text-muted sm:inline-flex">
            <span
              className={`size-1.5 rounded-full ${
                health.isLoading
                  ? "bg-zinc-500"
                  : apiOnline
                    ? "bg-accent"
                    : "bg-red-400"
              }`}
              aria-hidden="true"
            />
            {health.isLoading
              ? "Checking API"
              : apiOnline
                ? "API connected"
                : "API offline"}
          </span>
        </header>

        <main className="grid flex-1 items-center gap-12 py-12 lg:grid-cols-[1.08fr_0.92fr] lg:gap-16 lg:py-16">
          <section className="max-w-xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-accent/20 bg-accent/[0.05] px-3 py-1 font-mono text-[9px] font-medium tracking-[0.16em] text-muted uppercase">
              <ScanSearch className="size-3" aria-hidden="true" />
              Repository intelligence
            </p>

            <h1 className="mt-6 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
              Understand any codebase
              <span className="block font-mono text-accent-soft/90">
                before you open it.
              </span>
            </h1>

            <p className="mt-5 max-w-lg font-mono text-[13px] leading-7 tracking-[0.01em] text-muted">
              Sign in with GitHub to explore technology stacks, language
              distribution and repository structure in one focused workspace.
            </p>

            <ul className="mt-9 grid gap-2.5 sm:grid-cols-2">
              {FEATURES.map((feature) => {
                const Icon = feature.icon;

                return (
                  <li
                    key={feature.title}
                    className="rounded-xl border border-border bg-surface/50 p-3.5 transition-colors hover:border-accent/30"
                  >
                    <Icon className="size-4 text-accent-soft/70" aria-hidden="true" />
                    <p className="mt-2.5 font-mono text-[11px] font-medium tracking-[0.01em] text-foreground">
                      {feature.title}
                    </p>
                    <p className="mt-1 font-mono text-[10px] leading-5 tracking-[0.01em] text-muted">
                      {feature.description}
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-labelledby="signin-heading" className="mx-auto w-full max-w-md">
            <div className="rounded-2xl border border-border bg-surface/40 p-1 shadow-[0_28px_90px_rgba(0,0,0,0.5)] backdrop-blur-xl">
              <div className="rounded-[calc(1rem-1px)] border border-accent/10 bg-sidebar p-6 sm:p-8">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex size-11 items-center justify-center rounded-xl border border-accent/25 bg-accent/[0.06]">
                    <GithubIcon className="size-5 text-accent-soft" />
                  </span>
                  <span className="rounded-full border border-border px-2.5 py-1 font-mono text-[9px] font-medium tracking-[0.14em] text-muted uppercase">
                    OAuth 2.0
                  </span>
                </div>

                <h2
                  id="signin-heading"
                  className="mt-5 text-xl font-semibold tracking-tight text-foreground"
                >
                  Sign in to your workspace
                </h2>
                <p className="mt-2 font-mono text-[12px] leading-6 tracking-[0.01em] text-muted">
                  Continue with your GitHub account. New accounts get a workspace
                  automatically.
                </p>

                <a
                  href={signInUrl}
                  aria-disabled={checkingSession || authenticated}
                  onClick={(event) => {
                    if (checkingSession || authenticated) {
                      event.preventDefault();
                    }
                  }}
                  className={`mt-6 inline-flex w-full items-center justify-center gap-2.5 rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-accent-foreground transition-colors hover:brightness-105 focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none ${
                    checkingSession || authenticated
                      ? "pointer-events-none opacity-70"
                      : ""
                  }`}
                >
                  {checkingSession || authenticated ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <GithubIcon className="size-4" />
                  )}
                  {checkingSession
                    ? "Checking session…"
                    : authenticated
                      ? "Opening workspace…"
                      : "Continue with GitHub"}
                  {!checkingSession && !authenticated ? (
                    <ArrowRight className="size-4" aria-hidden="true" />
                  ) : null}
                </a>

                <p className="mt-4 text-center font-mono text-[10px] leading-5 tracking-[0.01em] text-muted">
                  We request only your public profile. Repository access is
                  granted separately through the GitHub App.
                </p>

                <div className="mt-6 space-y-2.5 border-t border-border pt-5">
                  {[
                    "Read-only access to repositories you select",
                    "Private repositories supported",
                    "Tokens stay in memory or secure cookies",
                  ].map((item) => (
                    <p
                      key={item}
                      className="flex items-start gap-2 font-mono text-[10px] leading-5 tracking-[0.01em] text-muted"
                    >
                      <CheckCircle2
                        className="mt-0.5 size-3.5 shrink-0 text-accent-soft/70"
                        aria-hidden="true"
                      />
                      {item}
                    </p>
                  ))}
                </div>
              </div>
            </div>

            <p className="mt-4 text-center font-mono text-[10px] tracking-[0.01em] text-muted">
              By continuing you agree to let Repo Detective read the repositories
              you authorize.
            </p>
          </section>
        </main>

        <footer className="flex flex-col gap-2 border-t border-border pt-5 text-[11px] text-muted sm:flex-row sm:items-center sm:justify-between">
          <p className="font-mono text-[10px]">Repo Detective · Codebase exploration workspace</p>
          <p className="inline-flex items-center gap-2 font-mono text-[10px]">
            <span
              className={`size-1.5 rounded-full ${
                health.isLoading
                  ? "bg-zinc-500"
                  : apiOnline
                    ? "bg-accent"
                    : "bg-red-400"
              }`}
              aria-hidden="true"
            />
            {health.isLoading
              ? "Checking API"
              : apiOnline
                ? "API connected"
                : "API offline"}
          </p>
        </footer>
      </div>
    </div>
  );
}
