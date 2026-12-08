"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, GitPullRequest, MessageSquare, Network } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Explore", icon: Compass },
  { href: "/visualize", label: "Visualize", icon: Network },
  { href: "/prepare", label: "Prepare", icon: MessageSquare },
  { href: "/contribution", label: "Contribution Guide", icon: GitPullRequest },
] as const;

function isActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Navigation({ className = "" }: { className?: string }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary navigation" className={className}>
      <ul className="flex items-center gap-1.5">
        {NAV_ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;

          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none ${
                  active
                    ? "border-white/15 bg-white/[0.08] text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
                    : "border-transparent text-muted hover:border-border/80 hover:bg-surface/80 hover:text-foreground"
                }`}
              >
                <Icon className="size-4" aria-hidden="true" />
                <span className="whitespace-nowrap">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
