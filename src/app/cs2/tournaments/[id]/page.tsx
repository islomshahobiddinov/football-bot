"use client";

import { Star } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Crest } from "@/components/Crest";
import { CsMatchRow, TeamFlag, TierBadge } from "@/components/cs";
import { Card, Empty, ErrorText, PageHeader, Segmented, SectionTitle, Spinner } from "@/components/ui";
import { useApi } from "@/lib/api-client";
import { formatDate, formatDay, formatTime } from "@/lib/format";
import type { CsMatch, CsStandingRow, CsTournamentDetails } from "@/lib/types";

function StandingsTable({ rows, favorites }: { rows: CsStandingRow[]; favorites: number[] }) {
  // Pley-off jadvalida faqat o'rinlar bo'ladi.
  const group = rows.some((r) => r.wins !== null);
  return (
    <Card className="px-2 py-1">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-hint">
            <th className="w-7 py-2 text-center font-normal">#</th>
            <th className="py-2 text-left font-normal">Jamoa</th>
            {group && (
              <>
                <th className="w-12 py-2 text-center font-normal">G–M</th>
                <th className="w-14 py-2 text-center font-normal">Xaritalar</th>
              </>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => {
            const fav = r.team.id !== null && favorites.includes(r.team.id);
            const diff = (r.mapWins ?? 0) - (r.mapLosses ?? 0);
            return (
              <tr key={`${r.rank}-${r.team.id}`} className={fav ? "bg-amber-50" : undefined}>
                <td className="py-2 text-center text-hint tabular-nums">{r.rank}</td>
                <td className="py-2">
                  <Link href={`/cs2/teams/${r.team.id}`} className="flex min-w-0 items-center gap-2 active:opacity-60">
                    <Crest src={r.team.logo} size={18} />
                    <span className={`truncate ${fav ? "font-semibold" : ""}`}>
                      <TeamFlag location={r.team.location} />
                      {r.team.name}
                    </span>
                    {fav && <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" aria-label="Sevimli" />}
                  </Link>
                </td>
                {group && (
                  <>
                    <td className="py-2 text-center font-semibold tabular-nums">
                      {r.wins ?? 0}–{r.losses ?? 0}
                    </td>
                    <td className="py-2 text-center text-hint tabular-nums">
                      {r.mapWins ?? 0}–{r.mapLosses ?? 0}
                      <span className="ml-1 text-xs">({diff > 0 ? `+${diff}` : diff})</span>
                    </td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

function MatchList({ title, list, favorites }: { title: string; list: CsMatch[]; favorites: number[] }) {
  if (!list.length) return null;
  return (
    <div className="space-y-1.5">
      <SectionTitle count={list.length}>{title}</SectionTitle>
      <Card className="py-1">
        <ul className="divide-y divide-line">
          {list.map((m) => (
            <CsMatchRow key={m.id} match={m} favorites={favorites} showDay={formatDay} />
          ))}
        </ul>
      </Card>
    </div>
  );
}

export default function CsTournamentPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useMe();
  const { data, error, loading, reload } = useApi<CsTournamentDetails>(`/api/cs2/tournaments/${id}`);
  const [tab, setTab] = useState<"table" | "matches" | null>(null);
  const favorites = me.settings.csFavorites;
  const anyLive = !!data?.matches.some((m) => m.status === "running");

  // Jonli o'yin bo'lsa — hisob va jadval har daqiqada yangilanadi.
  useEffect(() => {
    if (!anyLive) return;
    const timer = setInterval(reload, 60_000);
    return () => clearInterval(timer);
  }, [anyLive, reload]);

  if (loading && !data) return <Spinner />;
  if (!data) return <ErrorText>{error}</ErrorText>;

  const t = data.tournament;
  const current = tab ?? (data.standings.length ? "table" : "matches");
  const live = data.matches.filter((m) => m.status === "running");
  const upcoming = data.matches.filter((m) => m.status === "not_started");
  const results = data.matches.filter((m) => m.status === "finished").reverse();
  const winner = t.winnerId !== null ? data.standings.find((r) => r.team.id === t.winnerId)?.team : undefined;

  return (
    <div className="space-y-4">
      <PageHeader title={t.event} subtitle={t.name} action={<TierBadge tier={t.tier} />} />

      <Card className="flex items-center gap-3">
        <Crest src={t.logo} size={36} />
        <dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-3 gap-y-1 text-sm">
          {t.beginAt && (
            <div>
              <dt className="text-xs text-hint">Sanalar</dt>
              <dd>
                {formatDate(t.beginAt)}
                {t.endAt ? ` – ${formatDate(t.endAt)}` : ""}
              </dd>
            </div>
          )}
          {t.prizepool && (
            <div>
              <dt className="text-xs text-hint">Sovrin jamg&apos;armasi</dt>
              <dd className="truncate">{t.prizepool}</dd>
            </div>
          )}
          {t.region && (
            <div>
              <dt className="text-xs text-hint">Hudud</dt>
              <dd>{t.region}</dd>
            </div>
          )}
          {winner && (
            <div>
              <dt className="text-xs text-hint">G&apos;olib</dt>
              <dd className="truncate font-semibold">🏆 {winner.name}</dd>
            </div>
          )}
        </dl>
      </Card>

      <Segmented
        options={[
          { value: "table", label: "Jadval" },
          { value: "matches", label: `O'yinlar · ${data.matches.length}` },
        ]}
        value={current}
        onChange={setTab}
      />
      <ErrorText>{error}</ErrorText>

      {current === "table" ? (
        data.standings.length ? (
          <>
            <StandingsTable rows={data.standings} favorites={favorites} />
            <p className="px-1 text-xs text-hint">
              {data.standings.some((r) => r.wins !== null)
                ? "G–M — g'alaba va mag'lubiyatlar, Xaritalar — yutilgan va yutqazilgan xaritalar."
                : "Pley-off: jamoalar egallagan (yoki hozirgi) o'rinlar."}{" "}
              Yangilangan: {formatTime(data.fetchedAt)}
            </p>
          </>
        ) : (
          <Empty>Bu turnir uchun jadval yo&apos;q.</Empty>
        )
      ) : data.matches.length ? (
        <>
          <MatchList title="🔴 Jonli" list={live} favorites={favorites} />
          <MatchList title="🗓 Kelgusi" list={upcoming} favorites={favorites} />
          <MatchList title="🏁 Natijalar" list={results} favorites={favorites} />
        </>
      ) : (
        <Empty>O&apos;yinlar hali e&apos;lon qilinmagan.</Empty>
      )}
    </div>
  );
}
