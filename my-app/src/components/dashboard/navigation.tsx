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
      <ul className="flex items-center justify-center gap-1">
        {NAV_ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;

          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`relative inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-medium transition-all duration-200 ease-out hover:-translate-y-0.5 active:translate-y-0 focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none ${
                  active
                    ? "text-foreground after:absolute after:inset-x-3.5 after:bottom-1 after:h-[2px] after:rounded-full after:bg-foreground"
                    : "text-muted hover:bg-white/[0.06] hover:text-foreground"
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
