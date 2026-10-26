import { escapeHtml } from "./bot";
import type { CsMatch, User } from "./db";
import {
  bestOfLabel,
  CS_OFF_STATUSES,
  CS_TIER_INFO,
  csIsFinished,
  csIsLive,
  csStatusLabel,
  formatLeft,
  formatTime,
} from "./format";
import type { CsStandingRow, CsTournament } from "./types";

function teamName(name: string, id: number | null, favorites: readonly number[]) {
  const text = escapeHtml(name);
  return id !== null && favorites.includes(id) ? `⭐ <b>${text}</b>` : text;
}

/** Qator uchun kerakli maydonlar (bazadagi yoki API'dan kelgan o'yin). */
export type CsLineMatch = Pick<
  CsMatch,
  "team1Id" | "team2Id" | "team1Name" | "team2Name" | "score1" | "score2" | "status" | "bestOf"
> & { kickoff: Date | string };

function teams(m: CsLineMatch, favorites: readonly number[]) {
  return [teamName(m.team1Name, m.team1Id, favorites), teamName(m.team2Name, m.team2Id, favorites)] as const;
}

const score = (m: CsLineMatch) => `<b>${m.score1 ?? 0}:${m.score2 ?? 0}</b>`;

/** Ro'yxatdagi bitta o'yin qatori. */
export function csMatchLine(m: CsLineMatch, favorites: readonly number[] = []): string {
  const [t1, t2] = teams(m, favorites);
  const bo = bestOfLabel(m.bestOf);
  if (csIsLive(m.status)) return `🔴 ${t1} ${score(m)} ${t2} · ${bo}`;
  if (csIsFinished(m.status)) return `🏁 ${t1} ${score(m)} ${t2}`;
  if (CS_OFF_STATUSES.includes(m.status)) return `⛔️ ${t1} – ${t2} · ${csStatusLabel(m.status)}`;
  return `🕒 ${formatTime(m.kickoff)}  ${t1} – ${t2} · ${bo}`;
}

export function csEventLabel(m: Pick<CsMatch, "eventName" | "tournamentName">) {
  return `🏆 ${escapeHtml(m.eventName)} · ${escapeHtml(m.tournamentName)}`;
}

/** O'yinlarni turnirlar bo'yicha guruhlab chiqaradi (turnirlar birinchi o'yini tartibida). */
export function csGroupedLines(
  list: CsMatch[],
  favorites: readonly number[] = [],
  line: (m: CsMatch) => string = (m) => csMatchLine(m, favorites),
): string[] {
  const groups = new Map<number, CsMatch[]>();
  for (const m of list) groups.set(m.tournamentId, [...(groups.get(m.tournamentId) ?? []), m]);
  const lines: string[] = [];
  for (const games of groups.values()) {
    if (lines.length) lines.push("");
    lines.push(`<b>${csEventLabel(games[0])}</b>`);
    lines.push(...games.map(line));
  }
  return lines;
}

export type CsNotifyKind = "soon" | "start" | "end";

/** Bildirishnoma: bir vaqtda bir nechta o'yin bo'lsa, bitta xabarda. */
export function csNotificationText(kind: Exclude<CsNotifyKind, "end">, list: CsMatch[], user: User): string {
  const many = list.length > 1;
  let head: string;
  if (kind === "start") head = many ? "🟢 <b>CS2 · O'yinlar boshlandi</b>" : "🟢 <b>CS2 · O'yin boshlandi</b>";
  else {
    const first = Math.min(...list.map((m) => m.kickoff.getTime()));
    head =
      first - Date.now() >= 50 * 60_000
        ? "⏰ <b>CS2 · 1 soatdan keyin boshlanadi</b>"
        : `⏰ <b>CS2 · ${formatLeft(first)}dan keyin boshlanadi</b>`;
  }
  const body = csGroupedLines(list, user.csFavorites, (m) => {
    const [t1, t2] = teams(m, user.csFavorites);
    const stage = m.stage ? ` · ${escapeHtml(m.stage)}` : "";
    return kind === "start"
      ? `🎮 ${t1} – ${t2} · ${bestOfLabel(m.bestOf)}${stage}`
      : `🕒 ${formatTime(m.kickoff)}  ${t1} – ${t2} · ${bestOfLabel(m.bestOf)}${stage}`;
  });
  const streams = list.filter((m) => m.stream).slice(0, 3);
  const links = streams.map((m) => `📺 <a href="${escapeHtml(m.stream!)}">${escapeHtml(m.team1Name)} – ${escapeHtml(m.team2Name)}</a>`);
  return [head, "", ...body, ...(kind === "start" && links.length ? ["", ...links] : [])].join("\n");
}

/** Xaritalar natijasi: "1. Mirage — NAVI". */
function mapLines(m: CsMatch): string[] {
  return m.games
    .filter((g) => g.status === "finished" && g.winnerId !== null)
    .map((g) => {
      const winner = g.winnerId === m.team1Id ? m.team1Name : g.winnerId === m.team2Id ? m.team2Name : "?";
      return `🗺 ${g.position}-xarita${g.map ? ` · ${escapeHtml(g.map)}` : ""} — <b>${escapeHtml(winner)}</b>`;
    });
}

/** "O'yin tugadi" xabari bitta o'yin uchun: turnir, hisob, xaritalar. */
export function csMatchEndText(m: CsMatch, user: User): string {
  const [t1, t2] = teams(m, user.csFavorites);
  const winner = m.winnerId === m.team1Id ? m.team1Name : m.winnerId === m.team2Id ? m.team2Name : null;
  const lines = [
    "🏁 <b>CS2 · O'yin tugadi</b>",
    csEventLabel(m) + (m.stage ? ` · ${escapeHtml(m.stage)}` : ""),
    "",
    `${t1} ${score(m)} ${t2} · ${bestOfLabel(m.bestOf)}`,
  ];
  const maps = mapLines(m);
  if (maps.length) lines.push("", ...maps);
  if (winner) lines.push("", `🏆 G'olib: <b>${escapeHtml(winner)}</b>`);
  return lines.join("\n");
}

export function tournamentTitle(t: Pick<CsTournament, "event" | "name" | "tier">) {
  const tier = t.tier ? ` · ${CS_TIER_INFO[t.tier].name}` : "";
  return `🏆 <b>${escapeHtml(t.event)}</b> · ${escapeHtml(t.name)}${tier}`;
}

/** Turnir jadvali monoshirift blokda: guruh — G/M va xaritalar farqi, pley-off — faqat o'rin. */
export function csStandingsBlock(rows: CsStandingRow[], favorites: readonly number[]): string {
  const group = rows.some((r) => r.wins !== null);
  const body = rows.map((r) => {
    const raw = r.team.acronym && r.team.name.length > 14 ? r.team.acronym : r.team.name;
    const name = raw.length > 14 ? `${raw.slice(0, 13)}.` : raw;
    const fav = r.team.id !== null && favorites.includes(r.team.id) ? "*" : " ";
    const cells = [String(r.rank).padStart(2), `${fav}${name.padEnd(14)}`];
    if (group) {
      const diff = (r.mapWins ?? 0) - (r.mapLosses ?? 0);
      cells.push(`${r.wins ?? 0}-${r.losses ?? 0}`.padStart(5), (diff > 0 ? `+${diff}` : String(diff)).padStart(4));
    }
    return cells.join(" ");
  });
  const head = group ? ` #  ${"Jamoa".padEnd(14)}   G-M   X±` : ` #  Jamoa`;
  return `<pre>${escapeHtml([head, ...body].join("\n"))}</pre>`;
}
