"use client";

import { Star } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Crest } from "@/components/Crest";
import { Card, Empty, ErrorText, Segmented, SectionTitle, Spinner } from "@/components/ui";
import { useApi } from "@/lib/api-client";
import { countryFlag, formatDay, formatTime, isFinished, isLive, leagueLabel, statusLabel } from "@/lib/format";
import type { MatchEvent, MatchPlayerRating, MatchTeam, MatchView } from "@/lib/types";

function Team({ team, won, favorite }: { team: MatchTeam; won: boolean; favorite: boolean }) {
  const flag = countryFlag(team.country);
  const body = (
    <>
      <Crest src={team.crest} size={48} />
      <span className={`line-clamp-2 text-center text-sm ${won ? "font-semibold" : ""}`}>
        {flag && <span className="mr-1">{flag}</span>}
        {team.name}
        {favorite && <Star className="ml-1 inline size-3.5 fill-amber-400 text-amber-400" aria-label="Sevimli" />}
      </span>
    </>
  );
  const className = "flex min-w-0 flex-1 flex-col items-center gap-2";
  return team.id !== null ? (
    <Link href={`/teams/${team.id}`} className={`${className} active:opacity-60`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

const EVENT_ICON: Record<MatchEvent["kind"], string> = {
  goal: "⚽️",
  "own-goal": "⚽️",
  penalty: "⚽️",
  "missed-penalty": "❌",
  yellow: "🟨",
  red: "🟥",
};

const EVENT_NOTE: Partial<Record<MatchEvent["kind"], string>> = {
  "own-goal": "avtogol",
  penalty: "penalti",
  "missed-penalty": "penalti o'tkazib yuborildi",
};

function EventSide({ e }: { e: MatchEvent }) {
  const note = EVENT_NOTE[e.kind];
  const goal = e.kind === "goal" || e.kind === "own-goal" || e.kind === "penalty";
  return (
    <div className={`min-w-0 ${e.home ? "text-right" : "text-left"}`}>
      <p className={`truncate ${goal ? "font-medium" : ""}`}>
        {e.home ? (
          <>
            {e.player} {EVENT_ICON[e.kind]}
          </>
        ) : (
          <>
            {EVENT_ICON[e.kind]} {e.player}
          </>
        )}
      </p>
      {(e.assist || note) && <p className="truncate text-xs text-hint">{e.assist ? `🅰️ ${e.assist}` : note}</p>}
    </div>
  );
}

function Events({ events }: { events: MatchEvent[] }) {
  return (
    <Card className="py-1">
      <ul className="divide-y divide-line">
        {events.map((e, i) => (
          <li key={i} className="grid grid-cols-[1fr_3.5rem_1fr] items-center gap-2 py-2.5 text-sm">
            {e.home ? <EventSide e={e} /> : <span />}
            <div className="text-center leading-tight">
              <span className="block text-xs text-hint tabular-nums">{e.minute}</span>
              {e.score && <span className="block font-semibold tabular-nums">{e.score}</span>}
            </div>
            {e.home ? <span /> : <EventSide e={e} />}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function StatBar({ home, away, label, share }: { home: string; away: string; label: string; share: number }) {
  const homeLead = share > 0.5;
  const awayLead = share < 0.5;
  return (
    <li className="space-y-1.5 py-2">
      <div className="flex items-center text-sm">
        <span className={`w-14 tabular-nums ${homeLead ? "font-semibold" : ""}`}>{home}</span>
        <span className="flex-1 text-center text-hint">{label}</span>
        <span className={`w-14 text-right tabular-nums ${awayLead ? "font-semibold" : ""}`}>{away}</span>
      </div>
      <div className="flex h-1.5 gap-1">
        <div className="flex flex-1 justify-end overflow-hidden rounded-full bg-line">
          <div
            className={`h-full rounded-full ${homeLead ? "bg-accent" : "bg-hint/60"}`}
            style={{ width: `${share * 100}%` }}
          />
        </div>
        <div className="flex-1 overflow-hidden rounded-full bg-line">
          <div
            className={`h-full rounded-full ${awayLead ? "bg-accent" : "bg-hint/60"}`}
            style={{ width: `${(1 - share) * 100}%` }}
          />
        </div>
      </div>
    </li>
  );
}

/** Baho rangi: 7.0 va yuqori — yashil, 6.0–6.9 — sariq, past — qizil. */
function RatingBadge({ rating }: { rating: number }) {
  const color = rating >= 7 ? "bg-success" : rating >= 6 ? "bg-amber-500" : "bg-danger";
  return (
    <span
      className={`inline-flex h-6 w-9 shrink-0 items-center justify-center rounded text-xs font-semibold text-white tabular-nums ${color}`}
    >
      {rating.toFixed(1)}
    </span>
  );
}

function Ratings({ list, best }: { list: MatchPlayerRating[]; best: number | null }) {
  if (!list.length) return <Empty>Baholar yo&apos;q.</Empty>;
  const avg = list.reduce((sum, p) => sum + p.rating, 0) / list.length;
  return (
    <Card className="py-1">
      <ul className="divide-y divide-line">
        {list.map((p) => (
          <li key={p.name} className="flex items-center gap-3 py-2 text-sm">
            <RatingBadge rating={p.rating} />
            <span className={`min-w-0 flex-1 truncate ${p.rating === best ? "font-semibold" : ""}`}>
              {p.name}
              {p.rating === best && " ⭐️"}
            </span>
            <span className="shrink-0 text-xs">
              {"⚽️".repeat(p.goals)}
              {"🅰️".repeat(p.assists)}
            </span>
            {p.substitute && <span className="shrink-0 text-xs text-hint tabular-nums">{p.minutes ?? "?"}&apos;</span>}
          </li>
        ))}
      </ul>
      <p className="border-t border-line py-2 text-xs text-hint">
        O&apos;rtacha baho: <span className="tabular-nums">{avg.toFixed(2)}</span> · daqiqalar — zaxiradan chiqqanlar
      </p>
    </Card>
  );
}

export default function FootballMatchPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useMe();
  const { data, error, loading, reload } = useApi<{ match: MatchView }>(`/api/matches/${id}`);
  const [side, setSide] = useState<"home" | "away">("home");
  const m = data?.match;
  const live = m ? isLive(m.status) : false;

  // Jonli o'yin hisobi har daqiqada yangilanadi.
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(reload, 60_000);
    return () => clearInterval(timer);
  }, [live, reload]);

  if (loading && !data) return <Spinner />;
  if (!m) return <ErrorText>{error}</ErrorText>;

  const done = isFinished(m.status);
  const home = m.homeScore ?? 0;
  const away = m.awayScore ?? 0;
  const d = m.details;
  const pen = d?.penalties;
  const homeWon = done && (home > away || (home === away && !!pen && (pen.home ?? 0) > (pen.away ?? 0)));
  const awayWon = done && (away > home || (home === away && !!pen && (pen.away ?? 0) > (pen.home ?? 0)));
  const fav = (t: MatchTeam) => t.id !== null && me.settings.favorites.includes(t.id);
  const label = statusLabel(m.status);
  const extras = [
    d?.halfTime ? `1-taym ${d.halfTime.home}:${d.halfTime.away}` : "",
    pen ? `Penaltilar ${pen.home}:${pen.away}` : "",
  ].filter(Boolean);

  return (
    <div className="space-y-4">
      <div className="px-1 pt-1">
        <p className="truncate font-semibold">{leagueLabel(m.league)}</p>
        <p className="truncate text-sm text-hint">
          {[m.matchday ? `${m.matchday}-tur` : "", `${formatDay(m.kickoff)}, ${formatTime(m.kickoff)}`]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>

      <Card className="flex items-center gap-2 py-5">
        <Team team={m.home} won={homeWon} favorite={fav(m.home)} />
        <div className="flex w-28 shrink-0 flex-col items-center gap-1">
          {live || done ? (
            <span className="text-3xl font-semibold tabular-nums">
              {home}:{away}
            </span>
          ) : (
            <span className="text-2xl font-semibold tabular-nums">{formatTime(m.kickoff)}</span>
          )}
          <span className={`text-xs ${live ? "font-medium text-danger" : "text-hint"}`}>
            {done ? "Tugadi" : live ? (m.status === "IN_PLAY" ? "Jonli" : label) : label || formatDay(m.kickoff)}
          </span>
          {extras.map((t) => (
            <span key={t} className="text-xs text-hint tabular-nums">
              {t}
            </span>
          ))}
        </div>
        <Team team={m.away} won={awayWon} favorite={fav(m.away)} />
      </Card>

      {done && !d && (
        <Empty>
          {m.detailsEnabled
            ? "Bu o'yin statistikasi hozircha mavjud emas."
            : "Statistika uchun serverda API_FOOTBALL_KEY sozlanmagan."}
        </Empty>
      )}
      {!done && <Empty>Statistika o&apos;yin tugagach ko&apos;rinadi.</Empty>}

      {d && d.events.length > 0 && (
        <div className="space-y-1.5">
          <SectionTitle>⚽️ Voqealar</SectionTitle>
          <Events events={d.events} />
        </div>
      )}

      {d && d.stats.length > 0 && (
        <div className="space-y-1.5">
          <SectionTitle>📊 Statistika</SectionTitle>
          <Card className="py-1">
            <ul>
              {d.stats.map((s) => (
                <StatBar key={s.label} home={s.home} away={s.away} label={s.label} share={s.homeShare} />
              ))}
            </ul>
          </Card>
        </div>
      )}

      {d && (d.ratings.home.length > 0 || d.ratings.away.length > 0) && (
        <div className="space-y-1.5">
          <SectionTitle>⭐️ O&apos;yinchilar baholari</SectionTitle>
          {d.best && (
            <p className="px-1 text-sm">
              Eng yaxshi o&apos;yinchi: <span className="font-semibold">{d.best.name}</span>{" "}
              <span className="text-hint">({d.best.team})</span> — {d.best.rating.toFixed(1)}
            </p>
          )}
          <Segmented
            options={[
              { value: "home", label: <span className="block truncate px-2">{m.home.name}</span> },
              { value: "away", label: <span className="block truncate px-2">{m.away.name}</span> },
            ]}
            value={side}
            onChange={setSide}
          />
          <Ratings list={d.ratings[side]} best={d.best?.rating ?? null} />
        </div>
      )}
    </div>
  );
}
