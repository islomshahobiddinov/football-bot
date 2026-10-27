"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PromoBadge } from "@/components/mma";
import { Card, Empty, ErrorText, PageHeader, SectionTitle, Segmented, Spinner } from "@/components/ui";
import { useApi } from "@/lib/api-client";
import { formatDate, formatDay, formatTime } from "@/lib/format";
import type { MmaEventSummary, MmaPromo } from "@/lib/types";

type Filter = "all" | MmaPromo;

function EventList({ title, list, upcoming }: { title: string; list: MmaEventSummary[]; upcoming: boolean }) {
  if (!list.length) return null;
  return (
    <div className="space-y-1.5">
      <SectionTitle count={list.length}>{title}</SectionTitle>
      <Card className="py-1">
        <ul className="divide-y divide-line">
          {list.map((e) => (
            <li key={e.id}>
              <Link href={`/mma/${e.id}`} className="flex items-center gap-3 py-2.5 active:opacity-60">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5">
                    <PromoBadge promo={e.promo} />
                    <span className="truncate font-medium">{e.name}</span>
                  </p>
                  <p className="truncate text-sm text-hint">
                    {[
                      e.status === "live" && "🔴 jonli",
                      upcoming ? `${formatDay(e.date)}, ${formatTime(e.date)}` : formatDate(e.date),
                      e.headline,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-hint" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

export default function MmaPage() {
  const { data, error, loading } = useApi<{ upcoming: MmaEventSummary[]; recent: MmaEventSummary[] }>(
    "/api/mma/events",
  );
  const [filter, setFilter] = useState<Filter>("all");
  const pick = (list: MmaEventSummary[]) => list.filter((e) => filter === "all" || e.promo === filter);
  const upcoming = pick(data?.upcoming ?? []);
  const recent = pick(data?.recent ?? []).slice(0, 8);

  return (
    <div className="space-y-4">
      <PageHeader title="MMA va boks" subtitle="UFC, PFL, Octagon, boks · jang kartalari va natijalar" />
      <Segmented
        options={[
          { value: "all", label: "Hammasi" },
          { value: "ufc", label: "UFC" },
          { value: "pfl", label: "PFL" },
          { value: "octagon", label: "Octagon" },
          { value: "boxing", label: "Boks" },
        ]}
        value={filter}
        onChange={setFilter}
      />
      <ErrorText>{error}</ErrorText>
      {loading && !data ? (
        <Spinner />
      ) : upcoming.length || recent.length ? (
        <>
          <EventList title="🗓 Kelgusi turnirlar" list={upcoming} upcoming />
          <EventList title="🏁 Soʻnggi turnirlar" list={recent} upcoming={false} />
        </>
      ) : (
        !error && <Empty>Turnirlar topilmadi.</Empty>
      )}
    </div>
  );
}
