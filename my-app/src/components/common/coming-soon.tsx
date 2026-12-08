import { Sparkles } from "lucide-react";

export function ComingSoon({ title }: { title: string }) {
  return (
    <section className="relative mx-auto flex min-h-[420px] w-full max-w-4xl items-center justify-center overflow-hidden rounded-xl border border-border/80 bg-gradient-to-br from-surface via-surface/90 to-background px-6 py-16 text-center shadow-[0_22px_60px_rgba(0,0,0,0.16)] sm:min-h-[520px]">
      <div className="pointer-events-none absolute -top-32 left-1/2 size-80 -translate-x-1/2 rounded-full bg-white/[0.035] blur-3xl" />
      <div className="relative flex max-w-md flex-col items-center">
        <span className="mb-6 flex size-14 items-center justify-center rounded-lg border border-white/15 bg-white/[0.06] text-foreground">
          <Sparkles className="size-6" aria-hidden="true" />
        </span>
        <p className="mb-3 text-[10px] font-semibold tracking-[0.18em] text-muted uppercase">
          {title}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Yet to come
        </h1>
      </div>
    </section>
  );
}
