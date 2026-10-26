"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useMe } from "@/components/AppShell";
import { Crest } from "@/components/Crest";
import { CsTabs, TierBadge } from "@/components/cs";
import { Card, Chips, Empty, ErrorText, PageHeader, SectionTitle, Spinner } from "@/components/ui";
import { useApi } from "@/lib/api-client";
import { CS_TIER_INFO, CS_TIERS, formatDate, type CsTier } from "@/lib/format";
import type { CsTournament } from "@/lib/types";

type Data = { running: CsTournament[]; upcoming: CsTournament[]; past: CsTournament[]; fetchedAt: string };
type Filter = "mine" | "all" | CsTier;

function dates(t: CsTournament) {
  if (!t.beginAt) return "";
  return t.endAt ? `${formatDate(t.beginAt)} – ${formatDate(t.endAt)}` : formatDate(t.beginAt);
}

function TournamentList({ title, list }: { title: string; list: CsTournament[] }) {
  if (!list.length) return null;
  return (
    <div className="space-y-1.5">
      <SectionTitle count={list.length}>{title}</SectionTitle>
      <Card className="py-1">
        <ul className="divide-y divide-line">
          {list.map((t) => (
            <li key={t.id}>
              <Link href={`/cs2/tournaments/${t.id}`} className="flex items-center gap-3 py-2.5 active:opacity-60">
                <Crest src={t.logo} size={28} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{t.event}</p>
                  <p className="truncate text-sm text-hint">
                    {[t.name, dates(t), t.prizepool].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <TierBadge tier={t.tier} />
                <ChevronRight className="size-4 shrink-0 text-hint" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

export default function CsTournamentsPage() {
  const { me } = useMe();
  const [filter, setFilter] = useState<Filter>(me.settings.csTiers.length ? "mine" : "all");
  const { data, error, loading } = useApi<Data>("/api/cs2/tournaments");

  const tiers: readonly CsTier[] =
    filter === "all" ? CS_TIERS : filter === "mine" ? me.settings.csTiers : [filter];
  const pick = (list: CsTournament[]) => list.filter((t) => t.tier && tiers.includes(t.tier));
  const options: { value: Filter; label: string }[] = [
    ...(me.settings.csTiers.length ? [{ value: "mine" as const, label: "⭐ Kuzatilayotgan" }] : []),
    ...CS_TIERS.map((t) => ({ value: t, label: CS_TIER_INFO[t].name })),
    { value: "all", label: "Hammasi" },
  ];
  const running = pick(data?.running ?? []);
  const upcoming = pick(data?.upcoming ?? []);
  const past = pick(data?.past ?? []);

  return (
    <div className="space-y-4">
      <PageHeader title="CS2" subtitle="Turnirlar, jadvallar va natijalar" />
      <CsTabs />
      <Chips options={options} value={filter} onChange={setFilter} />
      <ErrorText>{error}</ErrorText>

      {loading ? (
        <Spinner />
      ) : running.length || upcoming.length || past.length ? (
        <>
          <TournamentList title="🔴 Davom etmoqda" list={running} />
          <TournamentList title="🗓 Kelgusi" list={upcoming} />
          <TournamentList title="🏁 Yakunlangan" list={past} />
        </>
      ) : (
        !error && <Empty>Tanlangan darajada turnir yo&apos;q.</Empty>
      )}
    </div>
  );
}
