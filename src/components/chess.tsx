"use client";

import { fedFlag } from "@/lib/format";
import type { ChessGame, ChessPlayer } from "@/lib/types";

/** "Round 3" → "3-tur". */
export function roundLabel(name: string) {
  const n = name.match(/^Round\s+(\d+)(?:\.(\d+))?$/i);
  if (!n) return name;
  return n[2] ? `${n[1]}-tur, ${n[2]}-partiya` : `${n[1]}-tur`;
}

/** "Vokhidov, Shamsiddin" → "Vokhidov S.". */
export function shortName(name: string) {
  const [surname, first] = name.split(",").map((s) => s.trim());
  return first ? `${surname} ${first[0]}.` : surname;
}

/** Federatsiya bayrog'i; bayrog'i yo'qlari (masalan "FID") — qisqa kod. */
export function Fed({ fed }: { fed?: string }) {
  if (!fed) return null;
  const flag = fedFlag(fed);
  if (flag) {
    return (
      <span aria-label={fed} title={fed}>
        {flag}
      </span>
    );
  }
  return <span className="text-[10px] font-medium text-hint">{fed}</span>;
}

function Player({ p, won, align }: { p: ChessPlayer; won: boolean; align: "left" | "right" }) {
  const uzb = p.fed === "UZB";
  return (
    <div className={`flex min-w-0 flex-1 flex-col ${align === "right" ? "items-end text-right" : ""}`}>
      <span className={`flex max-w-full items-center gap-1 ${align === "right" ? "flex-row-reverse" : ""}`}>
        <Fed fed={p.fed} />
        <span className={`truncate text-sm ${won ? "font-semibold" : ""} ${uzb ? "text-fg" : ""}`}>
          {p.title && <span className="mr-0.5 text-[11px] font-semibold text-amber-700">{p.title}</span>}
          {shortName(p.name)}
        </span>
      </span>
      {p.rating && <span className="text-xs text-hint tabular-nums">{p.rating}</span>}
    </div>
  );
}

const RESULT: Record<string, string> = { "1-0": "1 – 0", "0-1": "0 – 1", "½-½": "½ – ½" };

/** Partiya qatori: oqlar — natija — qoralar. */
export function ChessGameRow({ game, url }: { game: ChessGame; url?: string }) {
  const [white, black] = game.players;
  const live = game.status === "*";
  const uzb = game.players.some((p) => p.fed === "UZB");
  const body = (
    <>
      <Player p={white} won={game.status === "1-0"} align="left" />
      <span
        className={`w-14 shrink-0 text-center text-sm tabular-nums ${
          live ? "font-medium text-danger" : "font-semibold"
        }`}
      >
        {live ? "⏳" : (RESULT[game.status] ?? game.status)}
      </span>
      <Player p={black} won={game.status === "0-1"} align="right" />
    </>
  );
  const className = `flex items-center gap-2 py-2.5 ${uzb ? "-mx-4 bg-sky-50 px-4" : ""}`;
  return (
    <li>
      {url ? (
        <a href={url} target="_blank" rel="noreferrer" className={`${className} active:opacity-60`}>
          {body}
        </a>
      ) : (
        <div className={className}>{body}</div>
      )}
    </li>
  );
}
