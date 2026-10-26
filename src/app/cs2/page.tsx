"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { CsMatchRow, CsTabs, TierBadge } from "@/components/cs";
import { DayStrip } from "@/components/DayStrip";
import { Card, Chips, Empty, ErrorText, PageHeader, Spinner } from "@/components/ui";
import { useApi } from "@/lib/api-client";
import { CS_TIER_INFO, CS_TIERS, csIsLive, type CsTier } from "@/lib/format";
import type { CsMatch } from "@/lib/types";

type Filter = "mine" | "all" | CsTier;

export default function CsMatchesPage() {
  const { me } = useMe();
  const [day, setDay] = useState(0);
  const [filter, setFilter] = useState<Filter>(me.settings.csTiers.length ? "mine" : "all");
  const { data, error, loading, reload } = useApi<{ matches: CsMatch[] }>(`/api/cs2/matches?day=${day}`);

  const list = data?.matches ?? [];
  const anyLive = list.some((m) => csIsLive(m.status));
  // Jonli o'yin bo'lsa yoki bugungi kun ochiq bo'lsa — natijalar har daqiqada yangilanadi.
  useEffect(() => {
    if (!anyLive && day !== 0) return;
    const id = setInterval(reload, 60_000);
    return () => clearInterval(id);
  }, [anyLive, day, reload]);

  const tiers: readonly CsTier[] =
    filter === "all" ? CS_TIERS : filter === "mine" ? me.settings.csTiers : [filter];
  const shown = list.filter((m) => m.tier && tiers.includes(m.tier));
  // Turnirlar bo'yicha guruhlar (birinchi o'yini tartibida); jonli o'yinli turnirlar tepada.
  const byTournament = new Map<number, CsMatch[]>();
  for (const m of shown) byTournament.set(m.tournamentId, [...(byTournament.get(m.tournamentId) ?? []), m]);
  const groups = [...byTournament.values()].sort(
    (a, b) => Number(b.some((m) => csIsLive(m.status))) - Number(a.some((m) => csIsLive(m.status))),
  );

  const options: { value: Filter; label: string }[] = [
    ...(me.settings.csTiers.length ? [{ value: "mine" as const, label: "⭐ Kuzatilayotgan" }] : []),
    ...CS_TIERS.map((t) => ({ value: t, label: CS_TIER_INFO[t].name })),
    { value: "all", label: "Hammasi" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="CS2" subtitle="O'yinlar va natijalar · Toshkent vaqti" />
      <CsTabs />
      <DayStrip value={day} onChange={setDay} />
      <Chips options={options} value={filter} onChange={setFilter} />

      {!me.csReady && <ErrorText>Serverda PANDASCORE_TOKEN sozlanmagan — CS2 o&apos;yinlari yuklanmaydi.</ErrorText>}
      <ErrorText>{error}</ErrorText>

      {loading && !data ? (
        <Spinner />
      ) : groups.length ? (
        groups.map((games) => {
          const first = games[0];
          return (
            <div key={first.tournamentId} className="space-y-1.5">
              <Link
                href={`/cs2/tournaments/${first.tournamentId}`}
                className="flex min-h-8 items-center gap-2 px-1 active:opacity-60"
              >
                <h2 className="min-w-0 flex-1 truncate text-sm font-medium text-hint">
                  {first.event} · {first.tournament}
                </h2>
                <TierBadge tier={first.tier} />
                <ChevronRight className="size-4 shrink-0 text-hint" aria-hidden />
              </Link>
              <Card className="py-1">
                <ul className="divide-y divide-line">
                  {games.map((m) => (
                    <CsMatchRow key={m.id} match={m} favorites={me.settings.csFavorites} />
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
