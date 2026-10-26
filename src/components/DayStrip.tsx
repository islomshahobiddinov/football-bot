"use client";

import { useEffect, useRef } from "react";
import { addDays, formatDate, shortDay, startOfDay } from "@/lib/format";

// Bazada 2 kun oldin va 7 kun keyingi o'yinlar bor.
const DAYS = Array.from({ length: 9 }, (_, i) => i - 2);

/** Kun tanlagich: kecha-oldin … 6 kundan keyin. */
export function DayStrip({ value, onChange }: { value: number; onChange: (d: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // Tanlangan kun ko'rinib turishi uchun.
  useEffect(() => {
    ref.current?.querySelector("[aria-pressed=true]")?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [value]);
  const today = startOfDay();
  return (
    <div ref={ref} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
      {DAYS.map((d) => {
        const day = addDays(today, d);
        const active = d === value;
        return (
          <button
            key={d}
            type="button"
            onClick={() => onChange(d)}
            aria-pressed={active}
            className={`flex h-14 min-w-14 shrink-0 flex-col items-center justify-center rounded-xl px-2 transition-colors ${
              active ? "bg-accent text-accent-fg" : "bg-section text-fg"
            }`}
          >
            <span className="text-sm font-medium">{shortDay(day)}</span>
            <span className={`text-xs ${active ? "opacity-70" : "text-hint"}`}>{formatDate(day)}</span>
          </button>
        );
      })}
    </div>
  );
}
