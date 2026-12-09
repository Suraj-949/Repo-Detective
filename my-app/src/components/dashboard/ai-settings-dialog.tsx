"use client";

import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { toApiError } from "@/lib/api/client";
import { useAiSettings, useDeleteAiKey, useSaveAiKey } from "@/lib/hooks/use-ai";

interface AiSettingsDialogProps {
  open: boolean;
  onClose: () => void;
}

const secondaryButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground transition-colors hover:border-accent/40 hover:bg-surface focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none disabled:cursor-wait disabled:opacity-60";

const primaryButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-accent bg-accent px-3 py-2 text-xs font-semibold text-accent-foreground transition hover:brightness-105 focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none disabled:cursor-wait disabled:opacity-60";

export function AiSettingsDialog({ open, onClose }: AiSettingsDialogProps) {
  const [apiKey, setApiKey] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const settingsQuery = useAiSettings(open);
  const saveMutation = useSaveAiKey();
  const deleteMutation = useDeleteAiKey();

  useEffect(() => {
    if (!open) {
      return;
    }

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    return () => {
      previouslyFocused?.focus();
    };
  }, [open]);

  useEffect(() => {
    if (open && settingsQuery.data) {
      inputRef.current?.focus();
    }
  }, [open, settingsQuery.data]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== "Tab" || !panelRef.current) {
        return;
      }

      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), a[href]',
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (!first || !last) {
        return;
      }

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFeedback(null);

    const trimmed = apiKey.trim();
    if (trimmed.length < 20) {
      setError("Enter a valid OpenRouter API key.");
      return;
    }

    try {
      const result = await saveMutation.mutateAsync(trimmed);
      setApiKey("");
      setFeedback(
        result.validated
          ? "Key saved and verified with OpenRouter."
          : (result.warning ?? "Key saved."),
      );
    } catch (mutationError) {
      setError(toApiError(mutationError).message);
    }
  }

  async function handleRemove() {
    setError(null);
    setFeedback(null);

    try {
      await deleteMutation.mutateAsync();
      setFeedback("Your OpenRouter key was removed.");
    } catch (mutationError) {
      setError(toApiError(mutationError).message);
    }
  }

  if (!open || typeof document === "undefined") {
    return null;
  }

  const settings = settingsQuery.data;
  const saving = saveMutation.isPending;
  const removing = deleteMutation.isPending;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-4 backdrop-blur-sm sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-settings-title"
        aria-describedby="ai-settings-description"
        className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-sidebar shadow-[0_28px_90px_rgba(0,0,0,0.6)]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-accent/40 bg-accent/10">
              <KeyRound className="size-4 text-accent-soft" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="ai-settings-title"
                className="text-sm font-semibold text-foreground"
              >
                AI settings
              </h2>
              <p
                id="ai-settings-description"
                className="mt-0.5 font-mono text-[10px] leading-4 text-muted"
              >
                OpenRouter powers AI explanations in the Code Explorer.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI settings"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-border text-muted transition-colors hover:border-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-5 px-5 py-5">
          {settingsQuery.isPending ? (
            <p
              className="flex items-center gap-2 font-mono text-[11px] text-muted"
              role="status"
            >
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              Loading AI settings…
            </p>
          ) : settingsQuery.isError ? (
            <p className="border border-red-500/30 bg-red-500/5 px-3 py-2 font-mono text-[10px] leading-5 text-red-300">
              {toApiError(settingsQuery.error).message}
            </p>
          ) : settings ? (
            <>
              <dl className="space-y-2 border border-border bg-background/60 px-3.5 py-3">
                <div className="flex items-center justify-between gap-3">
                  <dt className="font-mono text-[10px] tracking-[0.08em] text-muted uppercase">
                    Server key
                  </dt>
                  <dd className="inline-flex items-center gap-1.5 font-mono text-[10px] text-foreground">
                    <span
                      className={`size-1.5 rounded-full ${
                        settings.serverKeyConfigured ? "bg-accent" : "bg-zinc-500"
                      }`}
                      aria-hidden="true"
                    />
                    {settings.serverKeyConfigured ? "Configured" : "Not configured"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="font-mono text-[10px] tracking-[0.08em] text-muted uppercase">
                    Your key
                  </dt>
                  <dd className="inline-flex items-center gap-1.5 font-mono text-[10px] text-foreground">
                    <span
                      className={`size-1.5 rounded-full ${
                        settings.userKeyConfigured ? "bg-accent" : "bg-zinc-500"
                      }`}
                      aria-hidden="true"
                    />
                    {settings.userKeyConfigured
                      ? (settings.keyHint ?? "Saved")
                      : "Not saved"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="font-mono text-[10px] tracking-[0.08em] text-muted uppercase">
                    Active source
                  </dt>
                  <dd className="font-mono text-[10px] text-foreground">
                    {settings.activeKeySource === "user"
                      ? "Your OpenRouter key"
                      : settings.activeKeySource === "server"
                        ? "Server key"
                        : "None"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="font-mono text-[10px] tracking-[0.08em] text-muted uppercase">
                    Model
                  </dt>
                  <dd className="truncate font-mono text-[10px] text-foreground">
                    {settings.defaultModel}
                  </dd>
                </div>
              </dl>

              <form onSubmit={handleSubmit} className="space-y-2.5">
                <label
                  htmlFor="openrouter-api-key"
                  className="block font-mono text-[10px] font-semibold tracking-[0.12em] text-muted uppercase"
                >
                  <span className="text-accent-soft/60">{"// "}</span>
                  {settings.userKeyConfigured
                    ? "Replace OpenRouter API key"
                    : "Add your OpenRouter API key"}
                </label>
                <div className="flex gap-2">
                  <input
                    ref={inputRef}
                    id="openrouter-api-key"
                    name="openrouter-api-key"
                    type="password"
                    value={apiKey}
                    onChange={(event) => setApiKey(event.target.value)}
                    placeholder="sk-or-v1-…"
                    autoComplete="off"
                    spellCheck={false}
                    className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 font-mono text-[11px] text-foreground placeholder:text-muted/65 transition focus:border-accent/60 focus:ring-1 focus:ring-accent/30 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                    disabled={saving || removing}
                  />
                  <button
                    type="submit"
                    className={primaryButtonClass}
                    disabled={saving || removing || apiKey.trim().length === 0}
                  >
                    {saving ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <ShieldCheck className="size-3.5" aria-hidden="true" />
                    )}
                    {saving ? "Saving…" : "Save"}
                  </button>
                </div>
                <p className="font-mono text-[10px] leading-5 text-muted">
                  Stored encrypted on the server and never returned to the
                  browser. It is only used for your AI requests.
                </p>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                <a
                  href="https://openrouter.ai/keys"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-mono text-[10px] text-muted transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                >
                  Create an OpenRouter key
                  <ExternalLink className="size-3" aria-hidden="true" />
                </a>
                {settings.userKeyConfigured ? (
                  <button
                    type="button"
                    onClick={() => void handleRemove()}
                    disabled={saving || removing}
                    className={secondaryButtonClass}
                  >
                    {removing ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    )}
                    {removing ? "Removing…" : "Remove key"}
                  </button>
                ) : null}
              </div>
            </>
          ) : null}

          {feedback ? (
            <p
              className="flex items-start gap-2 border border-accent/40 bg-accent/10 px-3 py-2 font-mono text-[10px] leading-5 text-accent-soft"
              role="status"
            >
              <CheckCircle2
                className="mt-0.5 size-3.5 shrink-0"
                aria-hidden="true"
              />
              {feedback}
            </p>
          ) : null}

          {error ? (
            <p
              className="border border-red-500/30 bg-red-500/5 px-3 py-2 font-mono text-[10px] leading-5 text-red-300"
              role="alert"
            >
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
