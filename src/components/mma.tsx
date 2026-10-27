"use client";

import { countryFlag, isUzbek, MMA_PROMO_INFO } from "@/lib/format";
import type { MmaFight, MmaFighter, MmaPromo } from "@/lib/types";

export function PromoBadge({ promo }: { promo: MmaPromo }) {
  return (
    <span
      className={`inline-flex h-5 shrink-0 items-center rounded px-1.5 text-[11px] font-semibold ${
        promo === "ufc"
          ? "bg-red-100 text-red-800"
          : promo === "pfl"
            ? "bg-sky-100 text-sky-800"
            : promo === "boxing"
              ? "bg-emerald-100 text-emerald-800"
              : "bg-amber-100 text-amber-800"
      }`}
    >
      {MMA_PROMO_INFO[promo].name}
    </span>
  );
}

/** "KO/TKO (Punches) · 2-raund 4:54". */
export function finishText(f: MmaFight) {
  const round = f.round ? `${f.round}-raund${f.time ? ` ${f.time}` : ""}` : null;
  return [f.method, round].filter(Boolean).join(" · ");
}

function Fighter({ p, state, align }: { p: MmaFighter; state: "won" | "lost" | null; align: "left" | "right" }) {
  const flag = countryFlag(p.country);
  return (
    <div className={`flex min-w-0 flex-1 flex-col ${align === "right" ? "items-end text-right" : ""}`}>
      <span
        className={`flex max-w-full items-center gap-1 ${align === "right" ? "flex-row-reverse" : ""} ${
          state === "lost" ? "text-hint" : ""
        }`}
      >
        {flag && <span aria-label={p.country ?? undefined}>{flag}</span>}
        <span className={`truncate text-sm ${state === "won" ? "font-semibold" : ""}`}>{p.name}</span>
        {state === "won" && (
          <span className="shrink-0 text-xs font-semibold text-success" aria-label="Gʻolib">
            ✓
          </span>
        )}
      </span>
      {p.record && <span className="text-xs text-hint tabular-nums">{p.record}</span>}
    </div>
  );
}

/** Jang qatori: jangchi — natija — jangchi; ostida vazn va g'alaba usuli. */
export function FightRow({ fight }: { fight: MmaFight }) {
  const [a, b] = fight.fighters;
  const uzb = fight.fighters.some((p) => isUzbek(p.country));
  const done = fight.status === "done";
  const state = (side: 0 | 1) => (!done || fight.winner === null ? null : fight.winner === side ? "won" : "lost");
  const center =
    fight.status === "live" ? (
      <span className="text-xs font-medium text-danger">● jonli</span>
    ) : done && fight.winner === null ? (
      <span className="text-xs font-medium">Durang</span>
    ) : (
      <span className="text-xs text-hint">vs</span>
    );
  const meta = [fight.title && `🏆 ${fight.title}`, fight.weight, done && finishText(fight)].filter(Boolean).join(" · ");
  return (
    <li className={`space-y-1 py-2.5 ${uzb ? "-mx-4 bg-sky-50 px-4" : ""}`}>
      <div className="flex items-center gap-2">
        <Fighter p={a} state={state(0)} align="left" />
        <span className="w-12 shrink-0 text-center">{center}</span>
        <Fighter p={b} state={state(1)} align="right" />
      </div>
      {meta && <p className="text-center text-xs text-hint">{meta}</p>}
    </li>
  );
}
