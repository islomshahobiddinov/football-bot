"use client";

import { ExternalLink } from "lucide-react";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChessGameRow, Fed, roundLabel, shortName } from "@/components/chess";
import { Card, Empty, ErrorText, PageHeader, Segmented, Spinner } from "@/components/ui";
import { useApi } from "@/lib/api-client";
import { formatDate, formatDay, formatTime } from "@/lib/format";
import type { ChessGame, ChessRound, ChessStanding, ChessTourDetails } from "@/lib/types";

const score = (s: number | undefined) => (s === undefined ? "0" : String(s).replace(".5", "½").replace(/^0½$/, "½"));

function Standings({ rows }: { rows: ChessStanding[] }) {
  return (
    <Card className="px-2 py-1">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-hint">
            <th className="w-7 py-2 text-center font-normal">#</th>
            <th className="py-2 text-left font-normal">Oʻyinchi</th>
            <th className="w-12 py-2 text-center font-normal">Ochko</th>
            <th className="w-12 py-2 text-center font-normal">Reyt.</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((p, i) => {
            const uzb = p.fed === "UZB";
            return (
              <tr key={`${p.name}-${i}`} className={uzb ? "bg-sky-50" : undefined}>
                <td className="py-2 text-center text-hint tabular-nums">{p.rank ?? i + 1}</td>
                <td className="py-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Fed fed={p.fed} />
                    <span className={`truncate ${uzb ? "font-semibold" : ""}`}>
                      {p.title && <span className="mr-0.5 text-[11px] font-semibold text-amber-700">{p.title}</span>}
                      {shortName(p.name)}
                    </span>
                  </div>
                </td>
                <td className="py-2 text-center font-semibold tabular-nums">
                  {score(p.score)}
                  <span className="text-xs font-normal text-hint">/{p.played ?? 0}</span>
                </td>
                <td className="py-2 text-center text-hint tabular-nums">{p.rating ?? ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

/** Turlar tanlagichi: jonli tur qizil nuqta bilan. */
function RoundStrip({ rounds, value, onChange }: { rounds: ChessRound[]; value: string; onChange: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector("[aria-pressed=true]")?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [value]);
  return (
    <div ref={ref} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
      {rounds.map((r) => {
        const active = r.id === value;
        return (
          <button
            key={r.id}
            type="button"
            onClick={() => onChange(r.id)}
            aria-pressed={active}
            className={`flex h-12 min-w-16 shrink-0 flex-col items-center justify-center rounded-xl px-2 transition-colors ${
              active ? "bg-accent text-accent-fg" : "bg-section text-fg"
            }`}
          >
            <span className="flex items-center gap-1 text-sm font-medium">
              {r.ongoing && <span className="size-1.5 animate-pulse rounded-full bg-danger" />}
              {roundLabel(r.name)}
            </span>
            {r.startsAt && (
              <span className={`text-[11px] ${active ? "opacity-70" : "text-hint"}`}>{formatDate(r.startsAt)}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function RoundGames({ round }: { round: ChessRound }) {
  const { data, error, loading, reload } = useApi<{ round: ChessRound; games: ChessGame[] }>(
    `/api/chess/rounds/${round.id}`,
  );
  // Jonli tur natijalari har daqiqada yangilanadi.
  useEffect(() => {
    if (!round.ongoing) return;
    const id = setInterval(reload, 60_000);
    return () => clearInterval(id);
  }, [round.ongoing, reload]);

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorText>{error}</ErrorText>;
  const games = data?.games ?? [];
  if (!games.length) {
    return (
      <Empty>
        {round.startsAt && !round.finished
          ? `Tur ${formatDay(round.startsAt).toLowerCase()} ${formatTime(round.startsAt)} da boshlanadi.`
          : "Partiyalar hali eʼlon qilinmagan."}
      </Empty>
    );
  }
  const finished = games.filter((g) => g.status !== "*").length;
  return (
    <div className="space-y-1.5">
      <p className="px-1 text-sm text-hint">
        {round.ongoing ? `🔴 Jonli · ${finished}/${games.length} ta partiya tugadi` : `${games.length} ta partiya`}
        {round.startsAt && ` · ${formatDay(round.startsAt)}, ${formatTime(round.startsAt)}`}
      </p>
      <Card className="py-1">
        <ul className="divide-y divide-line">
          {games.map((g) => (
            <ChessGameRow key={g.id} game={g} url={`${round.url}/${g.id}`} />
          ))}
        </ul>
      </Card>
      <p className="px-1 text-xs text-hint">Partiyani bossangiz — Lichess&apos;da ochiladi. 🇺🇿 — oʻzbek shaxmatchilari.</p>
    </div>
  );
}

export default function ChessTourPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, loading, reload } = useApi<ChessTourDetails>(`/api/chess/tours/${id}`);
  const [tab, setTab] = useState<"table" | "rounds" | null>(null);
  const [roundId, setRoundId] = useState<string | null>(null);
  const anyLive = !!data?.rounds.some((r) => r.ongoing);

  // Jonli tur bo'lsa — jadval va turlar holati (tur tugadimi) har daqiqada yangilanadi.
  useEffect(() => {
    if (!anyLive) return;
    const timer = setInterval(reload, 60_000);
    return () => clearInterval(timer);
  }, [anyLive, reload]);

  if (loading && !data) return <Spinner />;
  if (!data) return <ErrorText>{error}</ErrorText>;

  const { tour, rounds, standings } = data;
  const hasTable = standings.some((p) => p.played);
  const current = tab ?? (hasTable ? "table" : "rounds");
  // Standart: jonli tur, bo'lmasa oxirgi tugagan, bo'lmasa birinchisi.
  const defaultRound = rounds.find((r) => r.ongoing) ?? rounds.filter((r) => r.finished).at(-1) ?? rounds[0];
  const round = rounds.find((r) => r.id === roundId) ?? defaultRound;
  const [from, to] = tour.dates;
  const done = rounds.filter((r) => r.finished).length;

  return (
    <div className="space-y-4">
      <PageHeader
        title={tour.name}
        subtitle={`Turlar: ${done}/${rounds.length}${rounds.some((r) => r.ongoing) ? " · 🔴 jonli" : ""}`}
      />

      <Card className="space-y-1 text-sm">
        {from && (
          <p>
            <span className="text-hint">Sanalar: </span>
            {formatDate(from)}
            {to && to !== from ? ` – ${formatDate(to)}` : ""}
          </p>
        )}
        {tour.info.format && (
          <p>
            <span className="text-hint">Format: </span>
            {tour.info.format}
          </p>
        )}
        {tour.info.location && (
          <p>
            <span className="text-hint">Joy: </span>
            {tour.info.location}
          </p>
        )}
        {tour.info.tc && (
          <p>
            <span className="text-hint">Nazorat: </span>
            {tour.info.tc}
          </p>
        )}
        <a href={tour.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 pt-1 text-link">
          Lichess&apos;da koʻrish <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </Card>

      <Segmented
        options={[
          { value: "table", label: "Jadval" },
          { value: "rounds", label: "Natijalar" },
        ]}
        value={current}
        onChange={setTab}
      />

      {current === "table" ? (
        hasTable ? (
          <Standings rows={standings} />
        ) : (
          <Empty>Jadval birinchi tur oʻynalgach paydo boʻladi.</Empty>
        )
      ) : round ? (
        <>
          <RoundStrip rounds={rounds} value={round.id} onChange={setRoundId} />
          <RoundGames key={round.id} round={round} />
        </>
      ) : (
        <Empty>Turlar hali eʼlon qilinmagan.</Empty>
      )}
    </div>
  );
}
