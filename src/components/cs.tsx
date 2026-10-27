"use client";

import { Star } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  bestOfLabel,
  CS_TIER_INFO,
  csIsFinished,
  csIsLive,
  csStatusLabel,
  flagEmoji,
  formatTime,
  type CsTier,
} from "@/lib/format";
import type { CsMatch, CsTeamRef } from "@/lib/types";
import { Crest } from "./Crest";

/** CS2 bo'limi ichidagi almashtirgich: O'yinlar | Turnirlar. */
export function CsTabs() {
  const pathname = usePathname();
  const tabs = [
    { href: "/cs2", label: "O'yinlar" },
    { href: "/cs2/tournaments", label: "Turnirlar" },
  ];
  return (
    <nav className="grid grid-flow-col auto-cols-fr gap-1 rounded-lg bg-line/70 p-1">
      {tabs.map((t) => {
        const active = pathname === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            replace
            aria-current={active ? "page" : undefined}
            className={`flex h-8 items-center justify-center rounded-md text-sm font-medium transition-colors ${
              active ? "bg-section text-fg shadow-sm" : "text-hint"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function TierBadge({ tier }: { tier: CsTier | null }) {
  if (!tier) return null;
  const colors = { s: "bg-amber-100 text-amber-800", a: "bg-sky-100 text-sky-800", b: "bg-line text-hint" };
  return (
    <span className={`inline-flex h-5 shrink-0 items-center rounded px-1.5 text-[11px] font-semibold ${colors[tier]}`}>
      {CS_TIER_INFO[tier].name}
    </span>
  );
}

/** Jamoa davlati bayrog'i (PandaScore: "UA" → 🇺🇦). */
export function TeamFlag({ location }: { location: string | null | undefined }) {
  const flag = flagEmoji(location);
  if (!flag) return null;
  return (
    <span className="mr-1" aria-label={location ?? undefined} title={location ?? undefined}>
      {flag}
    </span>
  );
}

function TeamLine({
  team,
  score,
  bold,
  favorite,
}: {
  team: CsTeamRef;
  score: number | null;
  bold: boolean;
  favorite: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <Crest src={team.logo} />
      <span className={`min-w-0 flex-1 truncate ${bold ? "font-semibold" : ""} ${team.id === null ? "text-hint" : ""}`}>
        <TeamFlag location={team.location} />
        {team.name}
        {favorite && <Star className="ml-1 inline size-3.5 fill-amber-400 text-amber-400" aria-label="Sevimli" />}
      </span>
      {score !== null && <span className={`tabular-nums ${bold ? "font-semibold" : ""}`}>{score}</span>}
    </div>
  );
}

/** Ro'yxatdagi CS2 o'yini: bosilsa — o'yin sahifasi (xaritalar). */
export function CsMatchRow({
  match,
  favorites,
  showDay,
}: {
  match: CsMatch;
  favorites: number[];
  /** Vaqt o'rniga sana chiqadi (turnir va jamoa sahifalarida). */
  showDay?: (kickoff: string) => string;
}) {
  const live = csIsLive(match.status);
  const done = csIsFinished(match.status);
  const showScore = live || done;
  const label = csStatusLabel(match.status);
  const fav = (t: CsTeamRef) => t.id !== null && favorites.includes(t.id);
  const won = (t: CsTeamRef) => done && t.id !== null && t.id === match.winnerId;
  return (
    <li>
      <Link href={`/cs2/matches/${match.id}`} className="flex items-center gap-3 py-2.5 active:opacity-60">
        <div className="w-14 shrink-0 text-center text-sm">
          {live ? (
            <span className="inline-flex items-center gap-1 font-medium text-danger">
              <span className="size-1.5 animate-pulse rounded-full bg-danger" />
              {label}
            </span>
          ) : done ? (
            <span className="text-hint">{showDay ? showDay(match.kickoff) : label}</span>
          ) : label ? (
            <span className="text-xs text-danger">{label}</span>
          ) : (
            <span className="flex flex-col leading-tight">
              {showDay && <span className="text-xs text-hint">{showDay(match.kickoff)}</span>}
              <span className="font-medium tabular-nums">{formatTime(match.kickoff)}</span>
            </span>
          )}
          <span className="block text-[11px] text-hint">{bestOfLabel(match.bestOf)}</span>
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <TeamLine
            team={match.team1}
            score={showScore ? (match.score1 ?? 0) : null}
            bold={won(match.team1)}
            favorite={fav(match.team1)}
          />
          <TeamLine
            team={match.team2}
            score={showScore ? (match.score2 ?? 0) : null}
            bold={won(match.team2)}
            favorite={fav(match.team2)}
          />
        </div>
      </Link>
    </li>
  );
}
