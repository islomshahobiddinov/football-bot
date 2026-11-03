"use client";

import { Star } from "lucide-react";
import Link from "next/link";
import { Fragment, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Crest } from "@/components/Crest";
import { Card, Chips, Empty, ErrorText, FootballTabs, PageHeader, Spinner } from "@/components/ui";
import { useApi } from "@/lib/api-client";
import { formatTime, LEAGUE_CODES, LEAGUE_INFO, type LeagueCode } from "@/lib/format";
import type { StandingRow } from "@/lib/types";

const LEAGUE_OPTIONS = LEAGUE_CODES.map((code) => ({
  value: code,
  label: `${LEAGUE_INFO[code].flag} ${LEAGUE_INFO[code].short}`,
}));

export default function TablePage() {
  const { me, toggleFavorite } = useMe();
  const [league, setLeague] = useState<LeagueCode>(me.settings.leagues[0] ?? "PL");
  const { data, error, loading } = useApi<{ table: StandingRow[]; fetchedAt: string }>(
    `/api/standings/${league}`,
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const favorites = me.settings.favorites;

  async function star(teamId: number) {
    setActionError(null);
    try {
      await toggleFavorite(teamId);
    } catch (err) {
      setActionError((err as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Futbol"
        subtitle={data ? `Turnir jadvali · yangilangan: ${formatTime(data.fetchedAt)}` : LEAGUE_INFO[league].name}
      />
      <FootballTabs />
      <Chips options={LEAGUE_OPTIONS} value={league} onChange={setLeague} />
      <ErrorText>{error ?? actionError}</ErrorText>

      {loading ? (
        <Spinner />
      ) : data?.table.length ? (
        <Card className="px-2 py-1">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-hint">
                <th className="w-7 py-2 text-center font-normal">#</th>
                <th className="py-2 text-left font-normal">Jamoa</th>
                <th className="w-7 py-2 text-center font-normal">O</th>
                <th className="w-9 py-2 text-center font-normal">±</th>
                <th className="w-8 py-2 text-center font-normal">O&apos;</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.table.map((r, i) => {
                const fav = favorites.includes(r.teamId);
                const gd = r.goalsFor - r.goalsAgainst;
                // Guruhlar bo'lsa (AFC: Sharq / G'arb zonasi) — har birining boshida sarlavha.
                const groupStart = r.group && r.group !== data.table[i - 1]?.group;
                return (
                  <Fragment key={r.teamId}>
                    {groupStart && (
                      <tr>
                        <td colSpan={6} className="px-1 pt-3 pb-1.5 text-xs font-medium text-hint">
                          {r.group}
                        </td>
                      </tr>
                    )}
                    <tr className={fav ? "bg-amber-50" : undefined}>
                      <td className="py-2 text-center text-hint tabular-nums">{r.position}</td>
                      <td className="py-2">
                        <Link href={`/teams/${r.teamId}`} className="flex min-w-0 items-center gap-2 active:opacity-60">
                          <Crest src={r.crest} size={18} />
                          <span className={`truncate ${fav ? "font-semibold" : ""}`}>{r.shortName}</span>
                        </Link>
                      </td>
                      <td className="py-2 text-center tabular-nums">{r.played}</td>
                      <td className="py-2 text-center text-hint tabular-nums">{gd > 0 ? `+${gd}` : gd}</td>
                      <td className="py-2 text-center font-semibold tabular-nums">{r.points}</td>
                      <td className="py-1 text-center">
                        <button
                          type="button"
                          onClick={() => star(r.teamId)}
                          aria-pressed={fav}
                          aria-label={fav ? "Sevimlilardan olib tashlash" : "Sevimlilarga qo'shish"}
                          className="inline-flex size-8 items-center justify-center rounded-lg active:opacity-60"
                        >
                          <Star
                            className={`size-4 ${fav ? "fill-amber-400 text-amber-400" : "text-hint/50"}`}
                            aria-hidden
                          />
                        </button>
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </Card>
      ) : (
        !error && <Empty>Jadval hali yuklanmagan.</Empty>
      )}
      <p className="px-1 text-xs text-hint">
        ⭐ — sevimli jamoa: o&apos;yinlari ro&apos;yxatda ajratib ko&apos;rsatiladi. Jamoa profili — nomini bosing.
      </p>
    </div>
  );
}
