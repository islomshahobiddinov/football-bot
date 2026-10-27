"use client";

import { ChevronRight, Tv } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect } from "react";
import { useMe } from "@/components/AppShell";
import { Crest } from "@/components/Crest";
import { TeamFlag, TierBadge } from "@/components/cs";
import { Card, ErrorText, SectionTitle, Spinner } from "@/components/ui";
import { useApi } from "@/lib/api-client";
import { bestOfLabel, csIsFinished, csIsLive, csStatusLabel, formatDay, formatTime } from "@/lib/format";
import type { CsMatch, CsTeamRef } from "@/lib/types";

function Team({ team, won, favorite }: { team: CsTeamRef; won: boolean; favorite: boolean }) {
  const body = (
    <>
      <Crest src={team.logo} size={48} />
      <span className={`line-clamp-2 text-center text-sm ${won ? "font-semibold" : ""}`}>
        {favorite && "⭐ "}
        <TeamFlag location={team.location} />
        {team.name}
      </span>
    </>
  );
  const className = "flex min-w-0 flex-1 flex-col items-center gap-2";
  return team.id !== null ? (
    <Link href={`/cs2/teams/${team.id}`} className={`${className} active:opacity-60`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

export default function CsMatchPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useMe();
  const { data, error, loading, reload } = useApi<{ match: CsMatch }>(`/api/cs2/matches/${id}`);
  const m = data?.match;
  const live = m ? csIsLive(m.status) : false;

  // Jonli o'yin hisobi har daqiqada yangilanadi.
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(reload, 60_000);
    return () => clearInterval(timer);
  }, [live, reload]);

  if (loading && !data) return <Spinner />;
  if (!m) return <ErrorText>{error}</ErrorText>;

  const done = csIsFinished(m.status);
  const favorites = me.settings.csFavorites;
  const fav = (t: CsTeamRef) => t.id !== null && favorites.includes(t.id);
  // Tanlangan, lekin hali o'ynalmagan xaritalar ham ko'rinadi (nomi ma'lum bo'lsa).
  const games = m.games.filter((g) => g.status !== "not_started" || g.winnerId !== null || g.map);
  const nameOf = (teamId: number | null) =>
    teamId === m.team1.id ? m.team1.name : teamId === m.team2.id ? m.team2.name : null;

  return (
    <div className="space-y-4">
      <Link
        href={`/cs2/tournaments/${m.tournamentId}`}
        className="flex items-center gap-2 px-1 pt-1 active:opacity-60"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{m.event}</p>
          <p className="truncate text-sm text-hint">{[m.tournament, m.stage].filter(Boolean).join(" · ")}</p>
        </div>
        <TierBadge tier={m.tier} />
        <ChevronRight className="size-4 shrink-0 text-hint" aria-hidden />
      </Link>

      <Card className="flex items-center gap-2 py-5">
        <Team team={m.team1} won={done && m.winnerId === m.team1.id} favorite={fav(m.team1)} />
        <div className="flex w-28 shrink-0 flex-col items-center gap-1">
          {live || done ? (
            <span className="text-3xl font-semibold tabular-nums">
              {m.score1 ?? 0}:{m.score2 ?? 0}
            </span>
          ) : (
            <span className="text-2xl font-semibold tabular-nums">{formatTime(m.kickoff)}</span>
          )}
          <span className={`text-xs ${live ? "font-medium text-danger" : "text-hint"}`}>
            {csStatusLabel(m.status) || formatDay(m.kickoff)} · {bestOfLabel(m.bestOf)}
          </span>
        </div>
        <Team team={m.team2} won={done && m.winnerId === m.team2.id} favorite={fav(m.team2)} />
      </Card>

      {games.length > 0 && (
        <div className="space-y-1.5">
          <SectionTitle>🗺 Xaritalar</SectionTitle>
          <Card className="py-1">
            <ul className="divide-y divide-line">
              {games.map((g) => {
                const winner = nameOf(g.winnerId);
                return (
                  <li key={g.position} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="w-16 shrink-0 text-hint">{g.position}-xarita</span>
                    <span className="min-w-0 flex-1 truncate">{g.map ?? ""}</span>
                    {g.rounds && (
                      <span className="shrink-0 font-semibold tabular-nums">
                        {g.rounds[0]}:{g.rounds[1]}
                      </span>
                    )}
                    {winner ? (
                      <span className="truncate font-medium">✅ {winner}</span>
                    ) : g.status === "running" ? (
                      <span className="font-medium text-danger">Jonli</span>
                    ) : (
                      <span className="text-hint">—</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      )}

      <Card className="space-y-1 text-sm">
        <p>
          <span className="text-hint">Boshlanish: </span>
          {formatDay(m.kickoff)}, {formatTime(m.kickoff)}
        </p>
        <p>
          <span className="text-hint">Format: </span>
          {bestOfLabel(m.bestOf)} — {m.bestOf === 1 ? "bitta xarita" : `${Math.ceil(m.bestOf / 2)} ta xarita yutgan g'olib`}
        </p>
      </Card>

      {m.stream && !done && (
        <a
          href={m.stream}
          target="_blank"
          rel="noreferrer"
          className="flex h-11 items-center justify-center gap-2 rounded-lg bg-accent font-medium text-accent-fg active:opacity-70"
        >
          <Tv className="size-[18px]" aria-hidden />
          Translyatsiya
        </a>
      )}
    </div>
  );
}
