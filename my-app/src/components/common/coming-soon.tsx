import { Sparkles } from "lucide-react";

export function ComingSoon({ title }: { title: string }) {
  return (
    <section className="mx-auto flex min-h-[420px] w-full max-w-4xl items-center justify-center rounded-xl border border-border/80 bg-surface/60 px-6 py-16 text-center shadow-[0_22px_60px_rgba(0,0,0,0.16)] sm:min-h-[520px]">
      <div className="flex max-w-md flex-col items-center">
        <span className="mb-6 flex size-12 items-center justify-center rounded-xl border border-accent bg-accent text-accent-foreground">
          <Sparkles className="size-5" aria-hidden="true" />
        </span>
        <p className="mb-3 font-mono text-[9px] font-semibold tracking-[0.18em] text-muted uppercase">
          <span className="text-accent-soft/60">{"// "}</span>
          {title}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Yet to come
        </h1>
        <p className="mt-3 font-mono text-[12px] leading-6 tracking-[0.01em] text-muted">
          This part of the workspace is still being crafted.
        </p>
      </div>
    </section>
  );
}
