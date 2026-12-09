"use client";

import { Loader2, ScanSearch } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth/auth-provider";

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/login");
    }
  }, [status, router]);

  if (status !== "authenticated") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <div className="flex flex-col items-center gap-5 text-center">
          <span className="relative flex size-12 items-center justify-center rounded-xl border border-accent bg-accent shadow-[0_12px_40px_rgba(0,0,0,0.35)]">
            <ScanSearch className="size-5 text-accent-foreground" aria-hidden="true" />
            <Loader2
              className="absolute -right-1.5 -bottom-1.5 size-5 animate-spin rounded-full bg-background text-accent-soft"
              aria-hidden="true"
            />
          </span>
          <div>
            <p className="text-sm font-medium text-foreground">
              {status === "loading"
                ? "Restoring your session"
                : "Redirecting to sign in"}
            </p>
            <p className="mt-1.5 font-mono text-[11px] leading-5 text-muted">
              {status === "loading"
                ? "Checking your secure session before loading the workspace."
                : "You need to sign in to open the workspace."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
