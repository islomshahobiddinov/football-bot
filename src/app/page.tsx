"use client";

import { ChevronRight, Star } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Crest } from "@/components/Crest";
import { DayStrip } from "@/components/DayStrip";
import { Card, Chips, Empty, ErrorText, FootballTabs, PageHeader, SectionTitle, Spinner } from "@/components/ui";
import { useApi } from "@/lib/api-client";
import {
  countryFlag,
  formatTime,
  isFinished,
  isLive,
  LEAGUE_CODES,
  LEAGUE_INFO,
  leagueLabel,
  type LeagueCode,
  statusLabel,
} from "@/lib/format";
import type { Match, MatchTeam } from "@/lib/types";

function TeamLine({ team, score, bold, favorite }: { team: MatchTeam; score: string | null; bold: boolean; favorite: boolean }) {
  const name = (
    <>
      <Crest src={team.crest} />
      <span className={`min-w-0 flex-1 truncate ${bold ? "font-semibold" : ""}`}>
        {countryFlag(team.country) && (
          <span className="mr-1" aria-label={team.country ?? undefined}>
            {countryFlag(team.country)}
          </span>
        )}
        {team.name}
        {favorite && <Star className="ml-1 inline size-3.5 fill-amber-400 text-amber-400" aria-label="Sevimli" />}
      </span>
    </>
  );
  return (
    <div className="flex items-center gap-2">
      {/* Jamoa nomi — profiliga havola. */}
      {team.id ? (
        <Link
          href={`/teams/${team.id}`}
          className="relative z-10 flex min-w-0 flex-1 items-center gap-2 active:opacity-60"
        >
          {name}
        </Link>
      ) : (
        name
      )}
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
    <li className="relative flex items-center gap-3 py-2.5">
      {/* Butun qator — o'yin sahifasiga (jamoa nomlari esa jamoa profiliga). */}
      <Link href={`/matches/${match.id}`} className="absolute inset-0" aria-label="O'yin tafsilotlari" />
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
      <ChevronRight className="size-4 shrink-0 text-hint" aria-hidden />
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
      <PageHeader title="Futbol" subtitle="Top-5 chempionat va Chempionlar ligasi · Toshkent vaqti" />
      <FootballTabs />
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
