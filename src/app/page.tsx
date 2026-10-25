"use client";

import { Star } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Crest } from "@/components/Crest";
import { Card, Chips, Empty, ErrorText, PageHeader, SectionTitle, Spinner } from "@/components/ui";
import { useApi } from "@/lib/api-client";
import {
  addDays,
  formatDate,
  formatTime,
  isFinished,
  isLive,
  LEAGUE_CODES,
  LEAGUE_INFO,
  leagueLabel,
  type LeagueCode,
  shortDay,
  startOfDay,
  statusLabel,
} from "@/lib/format";
import type { Match, MatchTeam } from "@/lib/types";

// Bazada 2 kun oldin va 7 kun keyingi o'yinlar bor.
const DAYS = Array.from({ length: 9 }, (_, i) => i - 2);

function DayStrip({ value, onChange }: { value: number; onChange: (d: number) => void }) {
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

function TeamLine({ team, score, bold, favorite }: { team: MatchTeam; score: string | null; bold: boolean; favorite: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <Crest src={team.crest} />
      <span className={`min-w-0 flex-1 truncate ${bold ? "font-semibold" : ""}`}>
        {team.name}
        {favorite && <Star className="ml-1 inline size-3.5 fill-amber-400 text-amber-400" aria-label="Sevimli" />}
      </span>
      {score !== null && <span className={`tabular-nums ${bold ? "font-semibold" : ""}`}>{score}</span>}
    </div>
  );
}

function MatchRow({ match, favorites }: { match: Match; favorites: number[] }) {
  const live = isLive(match.status);
  const done = isFinished(match.status);
  const showScore = live || done;
  const home = match.homeScore ?? 0;
  const away = match.awayScore ?? 0;
  const label = statusLabel(match.status);
  const fav = (t: MatchTeam) => t.id !== null && favorites.includes(t.id);
  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className="w-14 shrink-0 text-center text-sm">
        {live ? (
          <span className="inline-flex items-center gap-1 font-medium text-danger">
            <span className="size-1.5 animate-pulse rounded-full bg-danger" />
            {match.status === "IN_PLAY" ? "Jonli" : label}
          </span>
        ) : done ? (
          <span className="text-hint">Tugadi</span>
        ) : label ? (
          <span className="text-xs text-danger">{label}</span>
        ) : (
          <span className="font-medium tabular-nums">{formatTime(match.kickoff)}</span>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <TeamLine
          team={match.home}
          score={showScore ? String(home) : null}
          bold={done && home > away}
          favorite={fav(match.home)}
        />
        <TeamLine
          team={match.away}
          score={showScore ? String(away) : null}
          bold={done && away > home}
          favorite={fav(match.away)}
        />
      </div>
    </li>
  );
}

const LEAGUE_FILTERS = [
  { value: "all" as const, label: "Hammasi" },
  ...LEAGUE_CODES.map((code) => ({ value: code, label: `${LEAGUE_INFO[code].flag} ${LEAGUE_INFO[code].short}` })),
];

export default function MatchesPage() {
  const { me } = useMe();
  const [day, setDay] = useState(0);
  const [league, setLeague] = useState<LeagueCode | "all">("all");
  const { data, error, loading, reload } = useApi<{ matches: Match[] }>(`/api/matches?day=${day}`);

  const list = data?.matches ?? [];
  const anyLive = list.some((m) => isLive(m.status));
  // Jonli o'yin bo'lsa yoki bugungi kun ochiq bo'lsa — natijalar har daqiqada yangilanadi.
  useEffect(() => {
    if (!anyLive && day !== 0) return;
    const id = setInterval(reload, 60_000);
    return () => clearInterval(id);
  }, [anyLive, day, reload]);

  const shown = list.filter((m) => league === "all" || m.league === league);
  const groups = LEAGUE_CODES.map((code) => ({ code, matches: shown.filter((m) => m.league === code) })).filter(
    (g) => g.matches.length,
  );

  return (
    <div className="space-y-4">
      <PageHeader title="O'yinlar" subtitle="Top-5 chempionat va Chempionlar ligasi · Toshkent vaqti" />
      <DayStrip value={day} onChange={setDay} />
      <Chips options={LEAGUE_FILTERS} value={league} onChange={setLeague} />

      {!me.dataReady && (
        <ErrorText>Serverda FOOTBALL_DATA_TOKEN sozlanmagan — o&apos;yinlar yuklanmaydi.</ErrorText>
      )}
      <ErrorText>{error}</ErrorText>

      {loading && !data ? (
        <Spinner />
      ) : groups.length ? (
        groups.map((g) => {
          const rounds = [...new Set(g.matches.map((m) => m.matchday).filter(Boolean))];
          return (
            <div key={g.code} className="space-y-1.5">
              <SectionTitle
                action={rounds.length === 1 ? <span className="text-sm text-hint">{rounds[0]}-tur</span> : undefined}
              >
                {leagueLabel(g.code)}
              </SectionTitle>
              <Card className="py-1">
                <ul className="divide-y divide-line">
                  {g.matches.map((m) => (
                    <MatchRow key={m.id} match={m} favorites={me.settings.favorites} />
                  ))}
                </ul>
              </Card>
            </div>
          );
        })
      ) : (
        <Empty>Bu kuni o&apos;yin yo&apos;q.</Empty>
      )}
    </div>
  );
}
