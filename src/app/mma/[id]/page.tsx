"use client";

import { ExternalLink } from "lucide-react";
import { useParams } from "next/navigation";
import { useEffect } from "react";
import { FightRow, PromoBadge } from "@/components/mma";
import { Card, Empty, ErrorText, PageHeader, SectionTitle, Spinner } from "@/components/ui";
import { useApi } from "@/lib/api-client";
import { formatDay, formatTime, isUzbek } from "@/lib/format";
import type { MmaEvent, MmaFight } from "@/lib/types";

function CardSection({ title, fights }: { title: string; fights: MmaFight[] }) {
  if (!fights.length) return null;
  return (
    <div className="space-y-1.5">
      <SectionTitle count={fights.length}>{title}</SectionTitle>
      <Card className="py-1">
        <ul className="divide-y divide-line">
          {fights.map((f) => (
            <FightRow key={f.id} fight={f} />
          ))}
        </ul>
      </Card>
    </div>
  );
}

export default function MmaEventPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, loading, reload } = useApi<MmaEvent>(`/api/mma/events/${id}`);
  const live = data?.status === "live";

  // Jonli turnirda natijalar har daqiqada yangilanadi.
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(reload, 60_000);
    return () => clearInterval(timer);
  }, [live, reload]);

  if (loading && !data) return <Spinner />;
  if (!data) return <ErrorText>{error}</ErrorText>;

  const done = data.fights.filter((f) => f.status === "done").length;
  const status =
    data.status === "live"
      ? `🔴 Jonli${data.fights.length ? ` · ${done}/${data.fights.length} ta jang tugadi` : ""}`
      : data.status === "done"
        ? done
          ? "🏁 Yakunlandi"
          : "⏳ Natijalar hali eʼlon qilinmagan"
        : `${formatDay(data.date)}, ${formatTime(data.date)}`;
  const uzbek = data.fights.some((f) => f.fighters.some((p) => isUzbek(p.country)));

  return (
    <div className="space-y-4">
      <PageHeader title={data.name} subtitle={status} action={<PromoBadge promo={data.promo} />} />

      <Card className="space-y-1 text-sm">
        {data.headline && (
          <p>
            <span className="text-hint">Asosiy jang: </span>
            {data.headline}
          </p>
        )}
        <p>
          <span className="text-hint">{data.promo === "ufc" ? "Asosiy kard: " : "Boshlanishi: "}</span>
          {formatDay(data.date)}, {formatTime(data.date)}
        </p>
        {data.location && (
          <p>
            <span className="text-hint">Joy: </span>
            {data.location}
          </p>
        )}
        <div className="flex flex-wrap gap-x-4 pt-1">
          {data.stream && data.status !== "done" && (
            <a href={data.stream} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-link">
              📺 Translyatsiya <ExternalLink className="size-3.5" aria-hidden />
            </a>
          )}
          <a href={data.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-link">
            {data.promo === "ufc" ? "ESPN'da" : "Octagon saytida"} koʻrish <ExternalLink className="size-3.5" aria-hidden />
          </a>
        </div>
      </Card>

      {data.fights.length ? (
        <>
          <CardSection title="Asosiy kard" fights={data.fights.filter((f) => f.card === "main")} />
          <CardSection title="Dastlabki janglar" fights={data.fights.filter((f) => f.card === "prelims")} />
          {uzbek && <p className="px-1 text-xs text-hint">Ajratilgan qatorlar — 🇺🇿 oʻzbek jangchilari.</p>}
        </>
      ) : (
        <Empty>Jang kartasi hali eʼlon qilinmagan.</Empty>
      )}
    </div>
  );
}
