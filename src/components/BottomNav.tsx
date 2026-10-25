"use client";

import type { LucideIcon } from "lucide-react";
import Link from "next/link";

export type NavItem = {
  key: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  href: string;
};

/** Pastki menyu. */
export function BottomNav({ items }: { items: NavItem[] }) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-section pb-[env(safe-area-inset-bottom)]">
      <div
        className="mx-auto grid max-w-xl"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map(({ key, label, icon: Icon, active, href }) => (
          <Link
            key={key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex min-w-0 flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors ${
              active ? "text-fg" : "text-hint"
            }`}
          >
            <Icon className="size-[22px]" strokeWidth={active ? 2 : 1.5} aria-hidden />
            <span className="truncate">{label}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
