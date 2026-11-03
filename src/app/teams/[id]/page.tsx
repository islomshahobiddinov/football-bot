"use client";

import { ExternalLink, Star } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useMe } from "@/components/AppShell";
import { Crest } from "@/components/Crest";
import { Card, Empty, ErrorText, Segmented, SectionTitle, Spinner } from "@/components/ui";
import { useApi } from "@/lib/api-client";
import { countryFlag, formatDay, formatTime, LEAGUE_INFO } from "@/lib/format";
import type { PlayerPosition, TeamGame, TeamProfile } from "@/lib/types";

function Tile({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl bg-section p-3">
      <p className="text-xs text-hint">{label}</p>
      <div className="text-xl font-semibold tabular-nums">{value}</div>
      {hint && <p className="text-xs text-hint tabular-nums">{hint}</p>}
    </div>
  );
}

const RESULT_INFO = {
  W: { letter: "G", title: "G'alaba", className: "bg-success" },
  D: { letter: "D", title: "Durang", className: "bg-hint" },
  L: { letter: "M", title: "Mag'lubiyat", className: "bg-danger" },
} as const;

function ResultBadge({ result }: { result: NonNullable<TeamGame["result"]> }) {
  const r = RESULT_INFO[result];
  return (
    <span
      className={`inline-flex size-6 shrink-0 items-center justify-center rounded text-xs font-semibold text-white ${r.className}`}
      title={r.title}
    >
      {r.letter}
    </span>
  );
}

function GameRow({ game }: { game: TeamGame }) {
  const played = game.goalsFor !== null && game.goalsAgainst !== null;
  const opponent = (
    <>
      <Crest src={game.opponent.crest} />
      <span className="min-w-0 flex-1 truncate">{game.opponent.name}</span>
    </>
  );
  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className="w-16 shrink-0 text-center text-xs leading-tight">
        <span className="block text-hint">{formatDay(game.kickoff)}</span>
        {!played && <span className="text-sm font-medium tabular-nums">{formatTime(game.kickoff)}</span>}
      </div>
      <div className="min-w-0 flex-1">
        {game.opponent.id ? (
          <Link href={`/teams/${game.opponent.id}`} className="flex items-center gap-2 active:opacity-60">
            {opponent}
          </Link>
        ) : (
          <div className="flex items-center gap-2">{opponent}</div>
        )}
        <p className="truncate text-xs text-hint">
          {game.home ? "Uyda" : "Mehmonda"}
          {game.competition && ` · ${game.competition}`}
        </p>
      </div>
      {played && (
        <span className="font-semibold tabular-nums">
          {game.goalsFor}:{game.goalsAgainst}
        </span>
      )}
      {game.result && <ResultBadge result={game.result} />}
    </li>
  );
}

function Games({ title, games }: { title: string; games: TeamGame[] }) {
  if (!games.length) return null;
  return (
    <div className="space-y-1.5">
      <SectionTitle>{title}</SectionTitle>
      <Card className="py-1">
        <ul className="divide-y divide-line">
          {games.map((g) => (
            <GameRow key={g.id} game={g} />
          ))}
        </ul>
      </Card>
    </div>
  );
}

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-2 text-sm">
      <span className="shrink-0 text-hint">{label}</span>
      <span className="min-w-0 text-right">{children}</span>
    </div>
  );
}

const POSITIONS: { value: PlayerPosition | null; label: string }[] = [
  { value: "GK", label: "🧤 Darvozabonlar" },
  { value: "DF", label: "🛡 Himoyachilar" },
  { value: "MF", label: "⚙️ Yarim himoyachilar" },
  { value: "FW", label: "⚡️ Hujumchilar" },
  { value: null, label: "Boshqalar" },
];

function Squad({ squad }: { squad: TeamProfile["squad"] }) {
  if (!squad.length) return <Empty>Tarkib haqida ma&apos;lumot yo&apos;q.</Empty>;
  return (
    <>
      {POSITIONS.map(({ value, label }) => {
        const players = squad.filter((p) => p.position === value);
        if (!players.length) return null;
        return (
          <div key={label} className="space-y-1.5">
            <SectionTitle count={players.length}>{label}</SectionTitle>
            <Card className="py-1">
              <ul className="divide-y divide-line">
                {players.map((p, i) => (
                  <li key={`${p.name}-${i}`} className="flex items-center gap-3 py-2 text-sm">
                    <span className="w-6 shrink-0 text-center text-hint tabular-nums">{p.number ?? ""}</span>
                    <span className="min-w-0 flex-1 truncate">
                      {countryFlag(p.nationality) && (
                        <span className="mr-1.5" title={p.nationality ?? undefined}>
                          {countryFlag(p.nationality)}
                        </span>
                      )}
                      {p.name}
                    </span>
                    {p.age !== null && <span className="shrink-0 text-hint tabular-nums">{p.age} yosh</span>}
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        );
      })}
    </>
  );
}

type Tab = "info" | "games" | "squad";

const TABS: { value: Tab; label: string }[] = [
  { value: "info", label: "Ma'lumot" },
  { value: "games", label: "O'yinlar" },
  { value: "squad", label: "Tarkib" },
];

export default function TeamPage() {
  const { id } = useParams<{ id: string }>();
  const { me, toggleFavorite } = useMe();
  const { data, error, loading } = useApi<TeamProfile>(`/api/teams/${id}`);
  const [tab, setTab] = useState<Tab>("info");
  const [actionError, setActionError] = useState<string | null>(null);

  if (loading && !data) return <Spinner />;
  if (!data) return <ErrorText>{error}</ErrorText>;

  const { team, standing, recent } = data;
  const fav = me.settings.favorites.includes(team.id);
  const wins = recent.filter((g) => g.result === "W").length;
  const draws = recent.filter((g) => g.result === "D").length;
  const losses = recent.filter((g) => g.result === "L").length;
  const scored = recent.reduce((s, g) => s + (g.goalsFor ?? 0), 0);
  const conceded = recent.reduce((s, g) => s + (g.goalsAgainst ?? 0), 0);
  const form = recent.slice(0, 5).flatMap((g) => (g.result ? [g.result] : []));

  async function star() {
    setActionError(null);
    try {
      await toggleFavorite(team.id);
    } catch (err) {
      setActionError((err as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center gap-3 pt-1">
        <Crest src={team.crest} size={52} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-semibold">{team.name}</h1>
          <p className="truncate text-sm text-hint">
            {[
              team.country && `${countryFlag(team.country)} ${team.country}`.trim(),
              team.founded && `${team.founded}-yil`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <button
          type="button"
          onClick={star}
          aria-pressed={fav}
          aria-label={fav ? "Sevimlilardan olib tashlash" : "Sevimlilarga qo'shish"}
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-section active:opacity-60"
        >
          <Star className={`size-5 ${fav ? "fill-amber-400 text-amber-400" : "text-hint"}`} aria-hidden />
        </button>
      </header>
      <ErrorText>{error ?? actionError}</ErrorText>
      <Segmented options={TABS} value={tab} onChange={setTab} />

      {tab === "info" && (
        <>
          {recent.length > 0 && (
            <div className="space-y-1.5">
              <SectionTitle>📊 So&apos;nggi {recent.length} ta o&apos;yin</SectionTitle>
              <div className="grid grid-cols-2 gap-2">
                <Tile label="G – D – M" value={`${wins} – ${draws} – ${losses}`} hint="g'alaba, durang, mag'lubiyat" />
                <Tile label="Gollar" value={`${scored}:${conceded}`} hint="urildi : o'tkazib yuborildi" />
                {standing && (
                  <Tile
                    label={standing.group ?? LEAGUE_INFO[standing.league].name}
                    value={`${standing.position}-o'rin`}
                    hint={`${standing.points} ochko · ${standing.played} o'yin`}
                  />
                )}
                <Tile
                  label="Forma (so'nggi 5)"
                  value={
                    <div className="mt-1.5 flex gap-1">
                      {form.map((r, i) => (
                        <ResultBadge key={i} result={r} />
                      ))}
                    </div>
                  }
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <SectionTitle>ℹ️ Jamoa haqida</SectionTitle>
            <Card className="divide-y divide-line py-1">
              {team.coach && (
                <InfoRow label="Bosh murabbiy">
                  {countryFlag(team.coach.nationality) && <span className="mr-1">{countryFlag(team.coach.nationality)}</span>}
                  {team.coach.name}
                </InfoRow>
              )}
              {team.venue && <InfoRow label="Stadion">{team.venue}</InfoRow>}
              {team.founded && <InfoRow label="Tashkil topgan">{team.founded}-yil</InfoRow>}
              {team.colors && <InfoRow label="Ranglari">{team.colors}</InfoRow>}
              {team.competitions.length > 0 && <InfoRow label="Turnirlar">{team.competitions.join(", ")}</InfoRow>}
              <InfoRow label="Tarkib">{data.squad.length} nafar o&apos;yinchi</InfoRow>
              {team.website && (
                <InfoRow label="Sayt">
                  <a href={team.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-link">
                    {team.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                    <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                </InfoRow>
              )}
            </Card>
          </div>

          <Games title="🗓 Keyingi o'yin" games={data.upcoming.slice(0, 1)} />
        </>
      )}

      {tab === "games" && (
        <>
          <Games title="🗓 Kelgusi o'yinlar" games={data.upcoming} />
          <Games title="🏁 So'nggi natijalar" games={recent} />
          {!recent.length && !data.upcoming.length && <Empty>O&apos;yinlar topilmadi.</Empty>}
        </>
      )}

      {tab === "squad" && <Squad squad={data.squad} />}

      <p className="px-1 text-xs text-hint">Yangilangan: {formatTime(data.fetchedAt)}</p>
    </div>
  );
}
