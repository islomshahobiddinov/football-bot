"use client";

import { Star } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useMe } from "@/components/AppShell";
import { Crest } from "@/components/Crest";
import { CsMatchRow } from "@/components/cs";
import { Card, Empty, ErrorText, SectionTitle, Spinner } from "@/components/ui";
import { useApi } from "@/lib/api-client";
import { flagEmoji, formatDay, formatTime } from "@/lib/format";
import type { CsTeamStats } from "@/lib/types";

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-section p-3">
      <p className="text-xs text-hint">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-hint tabular-nums">{hint}</p>}
    </div>
  );
}

const pct = (part: number, total: number) => (total ? `${Math.round((part / total) * 100)}%` : "—");

export default function CsTeamPage() {
  const { id } = useParams<{ id: string }>();
  const { me, toggleCsFavorite } = useMe();
  const { data, error, loading } = useApi<CsTeamStats>(`/api/cs2/teams/${id}`);
  const [actionError, setActionError] = useState<string | null>(null);

  if (loading && !data) return <Spinner />;
  if (!data) return <ErrorText>{error}</ErrorText>;

  const { team } = data;
  const favorites = me.settings.csFavorites;
  const fav = team.id !== null && favorites.includes(team.id);
  const maps = data.mapsWon + data.mapsLost;

  async function star() {
    if (team.id === null) return;
    setActionError(null);
    try {
      await toggleCsFavorite(team.id);
    } catch (err) {
      setActionError((err as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center gap-3 pt-1">
        <Crest src={team.logo} size={48} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-semibold">{team.name}</h1>
          <p className="text-sm text-hint">
            {[team.acronym, flagEmoji(team.location) || team.location].filter(Boolean).join(" · ")}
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

      {data.played ? (
        <>
          <div className="space-y-1.5">
            <SectionTitle>📊 So&apos;nggi {data.played} ta o&apos;yin</SectionTitle>
            <div className="grid grid-cols-2 gap-2">
              <Tile label="G'alabalar" value={pct(data.wins, data.played)} hint={`${data.wins} G – ${data.losses} M`} />
              <Tile
                label="Xaritalar"
                value={pct(data.mapsWon, maps)}
                hint={`${data.mapsWon} yutildi – ${data.mapsLost} boy berildi`}
              />
              <Tile
                label="Seriya"
                value={data.streak ? `${data.streak.count} ${data.streak.win ? "G" : "M"}` : "—"}
                hint={data.streak ? (data.streak.win ? "ketma-ket g'alaba" : "ketma-ket mag'lubiyat") : undefined}
              />
              <div className="rounded-xl bg-section p-3">
                <p className="text-xs text-hint">Forma (so&apos;nggi 5)</p>
                <div className="mt-1.5 flex gap-1">
                  {data.form.map((r, i) => (
                    <span
                      key={i}
                      className={`inline-flex size-6 items-center justify-center rounded text-xs font-semibold text-white ${
                        r === "W" ? "bg-success" : "bg-danger"
                      }`}
                      title={r === "W" ? "G'alaba" : "Mag'lubiyat"}
                    >
                      {r === "W" ? "G" : "M"}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {data.maps.length > 0 && (
            <div className="space-y-1.5">
              <SectionTitle>🗺 Xaritalar bo&apos;yicha</SectionTitle>
              <Card className="space-y-2.5">
                {data.maps.map((m) => (
                  <div key={m.name} className="space-y-1">
                    <div className="flex justify-between text-sm">
                      <span>{m.name}</span>
                      <span className="text-hint tabular-nums">
                        {m.won}/{m.played} · {pct(m.won, m.played)}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-line">
                      <div className="h-full rounded-full bg-success" style={{ width: pct(m.won, m.played) }} />
                    </div>
                  </div>
                ))}
              </Card>
            </div>
          )}
        </>
      ) : (
        <Empty>Tugagan o&apos;yinlar topilmadi.</Empty>
      )}

      {data.upcoming.length > 0 && (
        <div className="space-y-1.5">
          <SectionTitle>🗓 Kelgusi o&apos;yinlar</SectionTitle>
          <Card className="py-1">
            <ul className="divide-y divide-line">
              {data.upcoming.map((m) => (
                <CsMatchRow key={m.id} match={m} favorites={favorites} showDay={formatDay} />
              ))}
            </ul>
          </Card>
        </div>
      )}

      {data.recent.length > 0 && (
        <div className="space-y-1.5">
          <SectionTitle>🏁 So&apos;nggi natijalar</SectionTitle>
          <Card className="py-1">
            <ul className="divide-y divide-line">
              {data.recent.map((m) => (
                <CsMatchRow key={m.id} match={m} favorites={favorites} showDay={formatDay} />
              ))}
            </ul>
          </Card>
        </div>
      )}
      <p className="px-1 text-xs text-hint">Yangilangan: {formatTime(data.fetchedAt)}</p>
    </div>
  );
}
