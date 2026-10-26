"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { roundLabel } from "@/components/chess";
import { Card, Empty, ErrorText, PageHeader, SectionTitle, Spinner } from "@/components/ui";
import { useApi } from "@/lib/api-client";
import { formatDate } from "@/lib/format";
import type { ChessTourSummary } from "@/lib/types";

function dates(t: ChessTourSummary) {
  const [from, to] = t.dates;
  if (!from) return "";
  return to && to !== from ? `${formatDate(from)} – ${formatDate(to)}` : formatDate(from);
}

function TierBadge({ tier }: { tier: number | null }) {
  if (!tier || tier < 4) return null;
  return (
    <span
      className={`inline-flex h-5 shrink-0 items-center rounded px-1.5 text-[11px] font-semibold ${
        tier >= 5 ? "bg-amber-100 text-amber-800" : "bg-sky-100 text-sky-800"
      }`}
    >
      {tier >= 5 ? "Elita" : "Kuchli"}
    </span>
  );
}

function TourList({ title, list, link }: { title: string; list: ChessTourSummary[]; link: boolean }) {
  if (!list.length) return null;
  return (
    <div className="space-y-1.5">
      <SectionTitle count={list.length}>{title}</SectionTitle>
      <Card className="py-1">
        <ul className="divide-y divide-line">
          {list.map((t) => {
            const body = (
              <>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {t.uzb && "🇺🇿 "}
                    {t.name}
                  </p>
                  <p className="truncate text-sm text-hint">
                    {[
                      dates(t),
                      t.round && `${roundLabel(t.round.name)}${t.round.ongoing ? " · 🔴 jonli" : ""}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <TierBadge tier={t.tier} />
                {link && <ChevronRight className="size-4 shrink-0 text-hint" aria-hidden />}
              </>
            );
            return (
              <li key={t.id}>
                {link ? (
                  <Link href={`/chess/${t.id}`} className="flex items-center gap-3 py-2.5 active:opacity-60">
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 py-2.5">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}

export default function ChessPage() {
  const { data, error, loading } = useApi<{ active: ChessTourSummary[]; upcoming: ChessTourSummary[] }>(
    "/api/chess/tours",
  );
  return (
    <div className="space-y-4">
      <PageHeader title="Shaxmat" subtitle="Elita turnirlar va 🇺🇿 oʻzbek shaxmatchilari · Lichess" />
      <ErrorText>{error}</ErrorText>
      {loading && !data ? (
        <Spinner />
      ) : data && (data.active.length || data.upcoming.length) ? (
        <>
          <TourList title="🔴 Davom etmoqda" list={data.active} link />
          <TourList title="🗓 Tez orada" list={data.upcoming} link />
        </>
      ) : (
        !error && <Empty>Hozir kuzatilayotgan turnir yoʻq.</Empty>
      )}
    </div>
  );
}
