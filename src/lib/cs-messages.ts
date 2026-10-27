import { escapeHtml } from "./bot";
import type { CsMatch, User } from "./db";
import {
  bestOfLabel,
  CS_OFF_STATUSES,
  CS_TIER_INFO,
  csIsFinished,
  csIsLive,
  csStatusLabel,
  flagEmoji,
  formatLeft,
  formatTime,
} from "./format";
import type { CsStandingRow, CsTournament } from "./types";
import type { MapInfo } from "./cs-maps";

/** "🇺🇦 NAVI"; sevimli jamoa — ⭐ va qalin. */
function teamName(name: string, id: number | null, favorites: readonly number[], location?: string | null) {
  const flag = flagEmoji(location);
  const text = `${flag ? `${flag} ` : ""}${escapeHtml(name)}`;
  return id !== null && favorites.includes(id) ? `⭐ <b>${text}</b>` : text;
}

/** Qator uchun kerakli maydonlar (bazadagi yoki API'dan kelgan o'yin). */
export type CsLineMatch = Pick<
  CsMatch,
  "team1Id" | "team2Id" | "team1Name" | "team2Name" | "score1" | "score2" | "status" | "bestOf"
> &
  Partial<Pick<CsMatch, "team1Location" | "team2Location">> & { kickoff: Date | string };

function teams(m: CsLineMatch, favorites: readonly number[]) {
  return [
    teamName(m.team1Name, m.team1Id, favorites, m.team1Location),
    teamName(m.team2Name, m.team2Id, favorites, m.team2Location),
  ] as const;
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

/**
 * Bildirishnoma: bir vaqtda bir nechta o'yin bo'lsa, bitta xabarda.
 * `firstMaps` — "boshlandi" xabarida 1-xarita nomi (o'yin id → nom, bo3.gg'dan).
 */
export function csNotificationText(
  kind: Exclude<CsNotifyKind, "end">,
  list: CsMatch[],
  user: User,
  firstMaps?: Map<number, string>,
): string {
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
    const map = firstMaps?.get(m.id);
    return kind === "start"
      ? `🎮 ${t1} – ${t2} · ${bestOfLabel(m.bestOf)}${stage}${map ? `\n     🗺 1-xarita: ${escapeHtml(map)}` : ""}`
      : `🕒 ${formatTime(m.kickoff)}  ${t1} – ${t2} · ${bestOfLabel(m.bestOf)}${stage}`;
  });
  const streams = list.filter((m) => m.stream).slice(0, 3);
  const links = streams.map((m) => `📺 <a href="${escapeHtml(m.stream!)}">${escapeHtml(m.team1Name)} – ${escapeHtml(m.team2Name)}</a>`);
  return [head, "", ...body, ...(kind === "start" && links.length ? ["", ...links] : [])].join("\n");
}

/** Xarita nomi (bo3.gg'dan, bo'lmasa PandaScore'dan). */
const mapName = (m: CsMatch, position: number, info?: Map<number, MapInfo>) =>
  info?.get(position)?.map ?? m.games.find((g) => g.position === position)?.map ?? null;

/** G'olib nuqtai nazaridan raundlar: "13:11". */
function winnerRounds(m: CsMatch, position: number, info?: Map<number, MapInfo>) {
  const rounds = info?.get(position)?.rounds;
  const game = m.games.find((g) => g.position === position);
  if (!rounds || !game) return null;
  return game.winnerId === m.team1Id ? `${rounds[0]}:${rounds[1]}` : `${rounds[1]}:${rounds[0]}`;
}

/** Xaritalar natijasi: "🗺 1. Mirage — NAVI 13:11". */
function mapLines(m: CsMatch, info?: Map<number, MapInfo>): string[] {
  return finishedMaps(m).map((g) => {
    const winner = g.winnerId === m.team1Id ? m.team1Name : g.winnerId === m.team2Id ? m.team2Name : "?";
    const map = mapName(m, g.position, info);
    const rounds = winnerRounds(m, g.position, info);
    return `🗺 ${g.position}. ${map ? escapeHtml(map) : "xarita"} — <b>${escapeHtml(winner)}</b>${rounds ? ` ${rounds}` : ""}`;
  });
}

/** "O'yin tugadi" xabari bitta o'yin uchun: turnir, hisob, xaritalar (nomi va raundlari bilan). */
export function csMatchEndText(m: CsMatch, user: User, info?: Map<number, MapInfo>): string {
  const [t1, t2] = teams(m, user.csFavorites);
  const winner = m.winnerId === m.team1Id ? m.team1Name : m.winnerId === m.team2Id ? m.team2Name : null;
  const lines = [
    "🏁 <b>CS2 · O'yin tugadi</b>",
    csEventLabel(m) + (m.stage ? ` · ${escapeHtml(m.stage)}` : ""),
    "",
    // Xaritalar bo'lsa hisob ulardan (API'dagi umumiy hisob kechikishi mumkin), texnik g'alabada — API'dan.
    `${t1} ${finishedMaps(m).length ? `<b>${scoreAfter(m, Infinity).join(":")}</b>` : score(m)} ${t2} · ${bestOfLabel(m.bestOf)}`,
  ];
  const maps = mapLines(m, info);
  if (maps.length) lines.push("", ...maps);
  if (winner) lines.push("", `🏆 G'olib: <b>${escapeHtml(winner)}</b>`);
  return lines.join("\n");
}

/**
 * Xabar tahrirlangani haqida (Telegram tahrirda bildirishnoma bermaydi): asl xabarga javob sifatida
 * yangi qo'shilgan raundlar. `position` — bitta xarita, null — o'yinning barcha xaritalari.
 */
export function csEditedText(m: CsMatch, position: number | null, user: User, info?: Map<number, MapInfo>): string {
  const [t1, t2] = teams(m, user.csFavorites);
  const maps = mapLines(m, info).filter((_, i) => position === null || finishedMaps(m)[i].position === position);
  return ["✏️ <b>CS2 · Natija yangilandi</b> — raundlar hisobi", `${t1} – ${t2}`, "", ...maps].join("\n");
}

/** G'olibi aniq tugagan xaritalar, tartib bo'yicha. */
export function finishedMaps(m: Pick<CsMatch, "games">) {
  return m.games
    .filter((g) => g.status === "finished" && g.winnerId !== null)
    .sort((a, b) => a.position - b.position);
}

/** Shu xaritadan keyingi hisob (o'yinlar ro'yxatidagi hisob kechikishi mumkin). */
function scoreAfter(m: CsMatch, position: number): [number, number] {
  const done = finishedMaps(m).filter((g) => g.position <= position);
  return [done.filter((g) => g.winnerId === m.team1Id).length, done.filter((g) => g.winnerId === m.team2Id).length];
}

/** Bu xarita bilan o'yin hal bo'ldimi — unda natija "O'yin tugadi" xabarida keladi. */
export function decidesMatch(m: CsMatch, position: number) {
  const need = Math.ceil(m.bestOf / 2);
  return scoreAfter(m, position).some((s) => s >= need);
}

/** "Xarita tugadi" xabari: kim yutdi, umumiy hisob va o'yin qanday davom etadi. */
export function csMapEndText(m: CsMatch, position: number, user: User, info?: Map<number, MapInfo>): string {
  const game = m.games.find((g) => g.position === position);
  const [t1, t2] = teams(m, user.csFavorites);
  const [s1, s2] = scoreAfter(m, position);
  const winner = game?.winnerId === m.team1Id ? m.team1Name : m.team2Name;
  const map = mapName(m, position, info);
  const rounds = winnerRounds(m, position, info);
  const need = Math.ceil(m.bestOf / 2);
  const next = position + 1;
  // Xaritalar oldindan tanlanadi — keyingisining nomi odatda ma'lum.
  const nextMap = mapName(m, next, info);
  const nextLabel = `${next}-xarita${nextMap ? ` (${escapeHtml(nextMap)})` : ""}`;
  let outlook: string;
  if (s1 === need - 1 && s2 === need - 1) outlook = `🔥 Hal qiluvchi ${nextLabel} oldinda`;
  else if (s1 === need - 1) outlook = `⏳ ${escapeHtml(m.team1Name)} g'alabaga bir xarita qoldi · keyingi: ${nextLabel}`;
  else if (s2 === need - 1) outlook = `⏳ ${escapeHtml(m.team2Name)} g'alabaga bir xarita qoldi · keyingi: ${nextLabel}`;
  else outlook = `▶️ Keyingi: ${nextLabel}`;
  return [
    `🗺 <b>CS2 · ${position}-xarita tugadi</b>${map ? ` · ${escapeHtml(map)}` : ""}`,
    csEventLabel(m) + (m.stage ? ` · ${escapeHtml(m.stage)}` : ""),
    "",
    `✅ <b>${escapeHtml(winner)}</b> ${map ? `${escapeHtml(map)} xaritasini` : `${position}-xaritani`} yutdi${rounds ? ` · <b>${rounds}</b>` : ""}`,
    `${t1} <b>${s1}:${s2}</b> ${t2} · ${bestOfLabel(m.bestOf)}`,
    "",
    outlook,
  ].join("\n");
}

/** "Xarita boshlandi" xabari (2-xaritadan): nomi, joriy hisob, vaziyat va translyatsiya. */
export function csMapStartText(m: CsMatch, position: number, user: User, info?: Map<number, MapInfo>): string {
  const [t1, t2] = teams(m, user.csFavorites);
  const [s1, s2] = scoreAfter(m, position - 1);
  const map = mapName(m, position, info);
  const need = Math.ceil(m.bestOf / 2);
  let outlook = "";
  if (s1 === need - 1 && s2 === need - 1) outlook = "🔥 Hal qiluvchi xarita!";
  else if (s1 === need - 1) outlook = `⏳ ${escapeHtml(m.team1Name)} gʻalabaga bir xarita qoldi`;
  else if (s2 === need - 1) outlook = `⏳ ${escapeHtml(m.team2Name)} gʻalabaga bir xarita qoldi`;
  const lines = [
    `▶️ <b>CS2 · ${position}-xarita boshlandi</b>${map ? ` · ${escapeHtml(map)}` : ""}`,
    csEventLabel(m) + (m.stage ? ` · ${escapeHtml(m.stage)}` : ""),
    "",
    `${t1} <b>${s1}:${s2}</b> ${t2} · ${bestOfLabel(m.bestOf)}`,
  ];
  if (outlook) lines.push("", outlook);
  if (m.stream) lines.push("", `📺 <a href="${escapeHtml(m.stream)}">Translyatsiya</a>`);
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
