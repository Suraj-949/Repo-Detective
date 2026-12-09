"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  logoutAuthSession,
  refreshAuthSession,
} from "@/lib/api/client";
import type { AuthUser } from "@/lib/api/types";

type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  error: string | null;
  signOut: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    void refreshAuthSession()
      .then((session) => {
        if (active) {
          setUser(session.user);
          setStatus("authenticated");
        }
      })
      .catch(() => {
        if (active) {
          setUser(null);
          setStatus("unauthenticated");
        }
      });

    function handleSessionExpired() {
      queryClient.clear();
      setUser(null);
      setStatus("unauthenticated");
    }

    window.addEventListener("repo-detective:auth-expired", handleSessionExpired);

    return () => {
      active = false;
      window.removeEventListener(
        "repo-detective:auth-expired",
        handleSessionExpired,
      );
    };
  }, [queryClient]);

  const signOut = useCallback(async () => {
    setError(null);
    try {
      await logoutAuthSession();
      queryClient.clear();
      setUser(null);
      setStatus("unauthenticated");
    } catch (logoutError) {
      setError(
        logoutError instanceof Error
          ? logoutError.message
          : "Could not sign out. Please try again.",
      );
      throw logoutError;
    }
  }, [queryClient]);

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo(
    () => ({ user, status, error, signOut, clearError }),
    [user, status, error, signOut, clearError],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider.");
  }
  return context;
}
