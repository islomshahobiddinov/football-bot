import { escapeHtml } from "./bot";
import { LEAGUES, type League, type Match, type StandingRow, type User } from "./db";
import {
  formatLeft,
  formatTime,
  isFinished,
  isLive,
  leagueLabel,
  OFF_STATUSES,
  statusLabel,
} from "./format";

function teamName(name: string, id: number | null, favorites: readonly number[]) {
  const text = escapeHtml(name);
  return id !== null && favorites.includes(id) ? `⭐ <b>${text}</b>` : text;
}

function score(m: Match) {
  return `<b>${m.homeScore ?? 0}:${m.awayScore ?? 0}</b>`;
}

/** Ro'yxatdagi bitta o'yin qatori. */
export function matchLine(m: Match, favorites: readonly number[] = []): string {
  const home = teamName(m.homeName, m.homeId, favorites);
  const away = teamName(m.awayName, m.awayId, favorites);
  if (isLive(m.status)) {
    const note = m.status === "IN_PLAY" ? "" : ` · ${statusLabel(m.status)}`;
    return `🔴 ${home} ${score(m)} ${away}${note}`;
  }
  if (isFinished(m.status)) return `🏁 ${home} ${score(m)} ${away}`;
  if (OFF_STATUSES.includes(m.status)) return `⛔️ ${home} – ${away} · ${statusLabel(m.status)}`;
  return `🕒 ${formatTime(m.kickoff)}  ${home} – ${away}`;
}

/** O'yinlarni ligalar bo'yicha guruhlab chiqaradi. */
export function groupedLines(list: Match[], favorites: readonly number[] = []): string[] {
  const lines: string[] = [];
  for (const league of LEAGUES) {
    const games = list.filter((m) => m.league === league);
    if (!games.length) continue;
    if (lines.length) lines.push("");
    lines.push(`<b>${leagueLabel(league)}</b>`);
    lines.push(...games.map((m) => matchLine(m, favorites)));
  }
  return lines;
}

export type NotifyKind = "soon" | "start" | "end";

function notificationHeader(kind: NotifyKind, list: Match[]): string {
  const many = list.length > 1;
  if (kind === "start") return many ? "🟢 <b>O'yinlar boshlandi</b>" : "🟢 <b>O'yin boshlandi</b>";
  if (kind === "end") return many ? "🏁 <b>O'yinlar tugadi</b>" : "🏁 <b>O'yin tugadi</b>";
  // Odatda roppa-rosa 1 soat oldin; o'yin bazaga kech qo'shilgan bo'lsa — qolgan vaqt.
  const first = Math.min(...list.map((m) => m.kickoff.getTime()));
  return first - Date.now() >= 50 * 60_000
    ? "⏰ <b>1 soatdan keyin boshlanadi</b>"
    : `⏰ <b>${formatLeft(first)}dan keyin boshlanadi</b>`;
}

/** Bildirishnoma: bir vaqtda bir nechta o'yin bo'lsa, bitta xabarda. */
export function notificationText(kind: NotifyKind, list: Match[], user: User): string {
  const lines = [notificationHeader(kind, list), ""];
  for (const league of LEAGUES) {
    const games = list.filter((m) => m.league === league);
    if (!games.length) continue;
    if (lines.length > 2) lines.push("");
    lines.push(`<b>${leagueLabel(league)}</b>`);
    for (const m of games) {
      const home = teamName(m.homeName, m.homeId, user.favorites);
      const away = teamName(m.awayName, m.awayId, user.favorites);
      if (kind === "end") lines.push(`${home} ${score(m)} ${away}`);
      else if (kind === "start") lines.push(`⚽️ ${home} – ${away}`);
      else lines.push(`🕒 ${formatTime(m.kickoff)}  ${home} – ${away}`);
    }
  }
  return lines.join("\n");
}

/** Jadval monoshirift blokda: o'rin, jamoa, o'yinlar, to'p farqi, ochko. */
export function standingsText(league: League, table: StandingRow[], favorites: readonly number[]): string {
  const rows = table.map((r) => {
    const name = r.shortName.length > 13 ? `${r.shortName.slice(0, 12)}.` : r.shortName;
    const gd = r.goalsFor - r.goalsAgainst;
    return [
      String(r.position).padStart(2),
      `${favorites.includes(r.teamId) ? "*" : " "}${name.padEnd(13)}`,
      String(r.played).padStart(2),
      (gd > 0 ? `+${gd}` : String(gd)).padStart(4),
      String(r.points).padStart(3),
    ].join(" ");
  });
  const head = ` #  ${"Jamoa".padEnd(13)}  O    ±   O'`;
  return [
    `<b>${leagueLabel(league)}</b> · turnir jadvali`,
    "",
    `<pre>${escapeHtml([head, ...rows].join("\n"))}</pre>`,
    favorites.length ? "* — sevimli jamoa" : "",
  ]
    .filter(Boolean)
    .join("\n");
}
