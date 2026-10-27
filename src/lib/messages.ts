import type { AfEvent, Lineup, LineupPlayer, MatchDetails, PlayerRating } from "./api-football";
import { escapeHtml } from "./bot";
import { LEAGUES, type League, type Match, type StandingRow, type User } from "./db";
import {
  countryFlag,
  formatLeft,
  formatTime,
  isFinished,
  isLive,
  leagueLabel,
  OFF_STATUSES,
  statusLabel,
} from "./format";

/** "🇵🇹 Benfica"; sevimli jamoa — ⭐ va qalin. */
function teamName(name: string, id: number | null, favorites: readonly number[], country?: string | null) {
  const flag = countryFlag(country);
  const text = `${flag ? `${flag} ` : ""}${escapeHtml(name)}`;
  return id !== null && favorites.includes(id) ? `⭐ <b>${text}</b>` : text;
}

function score(m: Match) {
  return `<b>${m.homeScore ?? 0}:${m.awayScore ?? 0}</b>`;
}

/** Ro'yxatdagi bitta o'yin qatori. */
export function matchLine(m: Match, favorites: readonly number[] = []): string {
  const home = teamName(m.homeName, m.homeId, favorites, m.homeCountry);
  const away = teamName(m.awayName, m.awayId, favorites, m.awayCountry);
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
      const home = teamName(m.homeName, m.homeId, user.favorites, m.homeCountry);
      const away = teamName(m.awayName, m.awayId, user.favorites, m.awayCountry);
      if (kind === "end") lines.push(`${home} ${score(m)} ${away}`);
      else if (kind === "start") lines.push(`⚽️ ${home} – ${away}`);
      else lines.push(`🕒 ${formatTime(m.kickoff)}  ${home} – ${away}`);
    }
  }
  return lines.join("\n");
}

export type TeamLabels = { home: string; away: string };

const STAT_ROWS: [type: string, label: string][] = [
  ["Ball Possession", "Egalik"],
  ["expected_goals", "xG"],
  ["Total Shots", "Zarbalar"],
  ["Shots on Goal", "Darvozaga"],
  ["Corner Kicks", "Burchak"],
  ["Fouls", "Qoidabuzarlik"],
  ["Offsides", "Ofsayd"],
  ["Yellow Cards", "Sariq"],
  ["Red Cards", "Qizil"],
  ["Goalkeeper Saves", "Seyvlar"],
  ["Passes %", "Pas aniqligi"],
];

const minute = (e: AfEvent) => `${e.time.elapsed}${e.time.extra ? `+${e.time.extra}` : ""}'`;

/**
 * Gollar hisob o'zgarishi bilan. API avtogolni qaysi jamoaga yozishi aniq emas, shuning uchun
 * ikkala talqin yakuniy hisob bilan tekshiriladi; hech biri mos kelmasa hisob ko'rsatilmaydi.
 */
function goalLines(d: MatchDetails): [AfEvent, string][] {
  const goals = d.events.filter(
    (e) => e.type === "Goal" && e.detail !== "Missed Penalty" && e.comments !== "Penalty Shootout",
  );
  const run = (flipOwn: boolean) => {
    let home = 0;
    let away = 0;
    const scores = goals.map((e) => {
      const forHome = (e.team.id === d.homeId) !== (flipOwn && e.detail === "Own Goal");
      if (forHome) home++;
      else away++;
      return `${home}:${away}`;
    });
    return home === d.goals.home && away === d.goals.away ? scores : null;
  };
  const scores = run(false) ?? run(true);
  return goals.map((e, i) => {
    const note = e.detail === "Own Goal" ? " (avtogol)" : e.detail === "Penalty" ? " (pen.)" : "";
    const assist = e.assist.name && !note ? ` · ${escapeHtml(e.assist.name)}` : "";
    const score = scores ? ` <b>${scores[i]}</b>` : "";
    return [e, `⚽️ ${minute(e)}${score} ${escapeHtml(e.player.name ?? "?")}${note}${assist}`];
  });
}

function statsBlock(d: MatchDetails, teams: TeamLabels): string | null {
  const rows: string[] = [];
  for (const [type, label] of STAT_ROWS) {
    const values = d.stats.get(type);
    if (!values || values.every((v) => v === null)) continue;
    const [home, away] = values.map((v) => String(v ?? 0));
    rows.push(`${home.padStart(5)}  ${label.padEnd(13)}${away.padStart(5)}`);
  }
  if (!rows.length) return null;
  const head = `${teams.home.slice(0, 5).padStart(5)}  ${"".padEnd(13)}${teams.away.slice(0, 5).padStart(5)}`;
  return `<pre>${escapeHtml([head, ...rows].join("\n"))}</pre>`;
}

/** "O'yin tugadi" xabari bitta o'yin uchun: hisob, gollar, qizil kartochkalar, statistika. */
export function matchEndText(m: Match, d: MatchDetails | null, user: User, teams: TeamLabels): string {
  const home = teamName(m.homeName, m.homeId, user.favorites, m.homeCountry);
  const away = teamName(m.awayName, m.awayId, user.favorites, m.awayCountry);
  const round = m.matchday ? `, ${m.matchday}-tur` : "";
  const lines = [`🏁 <b>O'yin tugadi</b> · ${leagueLabel(m.league)}${round}`, "", `${home} ${score(m)} ${away}`];
  if (!d) return lines.join("\n");

  const extra = [
    d.halfTime.home !== null ? `1-taym: ${d.halfTime.home}:${d.halfTime.away}` : "",
    d.penalties ? `Penaltilar: ${d.penalties.home}:${d.penalties.away}` : "",
  ].filter(Boolean);
  if (extra.length) lines.push(extra.join(" · "));

  const reds = d.events
    .filter((e) => e.type === "Card" && e.detail !== "Yellow Card")
    .map((e): [AfEvent, string] => [e, `🟥 ${minute(e)} ${escapeHtml(e.player.name ?? "?")} · ${escapeHtml(e.team.name)}`]);
  // Gollar va qizil kartochkalar vaqt tartibida.
  const at = (e: AfEvent) => e.time.elapsed * 100 + (e.time.extra ?? 0);
  const events = [...goalLines(d), ...reds].sort((a, b) => at(a[0]) - at(b[0])).map(([, line]) => line);
  if (events.length) lines.push("", ...events);

  const stats = statsBlock(d, teams);
  if (stats) lines.push("", stats);
  if (d.best) {
    const rating = d.best.rating.toFixed(1);
    lines.push(`⭐️ Eng yaxshi o'yinchi: <b>${escapeHtml(d.best.name)}</b> (${escapeHtml(d.best.team)}) — ${rating}`);
  }
  return lines.join("\n");
}

/** Baho rangi: 🟢 7.0 va yuqori, 🟡 6.0–6.9, 🔴 6.0 dan past. */
const ratingMark = (r: number) => (r >= 7 ? "🟢" : r >= 6 ? "🟡" : "🔴");

function ratingLine(p: PlayerRating, best: boolean) {
  const marks = "⚽️".repeat(p.goals) + (p.assists ? ` ${"🅰️".repeat(p.assists)}` : "");
  const sub = p.substitute ? ` <i>(${p.minutes ?? "?"}')</i>` : "";
  const name = best ? `<b>${escapeHtml(p.name)}</b> ⭐️` : escapeHtml(p.name);
  return `${ratingMark(p.rating)} <b>${p.rating.toFixed(1)}</b>  ${name}${sub}${marks ? ` ${marks.trim()}` : ""}`;
}

/** O'yin tugagach o'yinchilar baholari (API-Football reytingi); baholar bo'lmasa — null. */
export function ratingsText(m: Match, d: MatchDetails | null, user: User): string | null {
  if (!d || (!d.ratings.home.length && !d.ratings.away.length)) return null;
  const home = teamName(m.homeName, m.homeId, user.favorites, m.homeCountry);
  const away = teamName(m.awayName, m.awayId, user.favorites, m.awayCountry);
  const lines = [`📊 <b>O'yinchilar baholari</b>`, `${home} ${score(m)} ${away}`];
  const top = d.best?.rating;
  for (const [name, list] of [[m.homeName, d.ratings.home], [m.awayName, d.ratings.away]] as const) {
    if (!list.length) continue;
    const avg = list.reduce((sum, p) => sum + p.rating, 0) / list.length;
    lines.push("", `<b>${escapeHtml(name)}</b> · o'rtacha ${avg.toFixed(2)}`);
    lines.push(...list.map((p) => ratingLine(p, p.rating === top)));
  }
  lines.push("", "<i>Qavsda — zaxiradan chiqib o'ynagan daqiqalari.</i>");
  return lines.join("\n");
}

/** Asosiy tarkib qatorlari: darvozabon, himoya, yarim himoya, hujum (sxema bo'yicha). */
function lineupRows(l: Lineup): string[] {
  const players = l.startXI.map((s) => s.player);
  const POS = ["G", "D", "M", "F"];
  // grid: "qator:ustun"; bo'lmasa — pozitsiya bo'yicha.
  const row = (p: LineupPlayer) => (p.grid ? Number(p.grid.split(":")[0]) : POS.indexOf(p.pos ?? "") + 1);
  const col = (p: LineupPlayer) => (p.grid ? Number(p.grid.split(":")[1]) : 0);
  const rows = new Map<number, LineupPlayer[]>();
  for (const p of [...players].sort((a, b) => col(a) - col(b))) {
    rows.set(row(p), [...(rows.get(row(p)) ?? []), p]);
  }
  return [...rows.entries()]
    .sort(([a], [b]) => a - b)
    .map(([r, list], i) => `${i === 0 && r === 1 ? "🧤 " : ""}${list.map((p) => escapeHtml(p.name)).join(", ")}`);
}

/** O'yin oldidan tarkiblar xabari. */
export function lineupText(m: Match, lineups: { home: Lineup; away: Lineup }, user: User): string {
  const home = teamName(m.homeName, m.homeId, user.favorites, m.homeCountry);
  const away = teamName(m.awayName, m.awayId, user.favorites, m.awayCountry);
  const lines = [
    `📋 <b>Tarkiblar</b> · ${leagueLabel(m.league)}`,
    `${home} – ${away} · 🕒 ${formatTime(m.kickoff)}`,
  ];
  for (const [name, l] of [[m.homeName, lineups.home], [m.awayName, lineups.away]] as const) {
    lines.push("", `<b>${escapeHtml(name)}</b>${l.formation ? ` · ${escapeHtml(l.formation)}` : ""}`);
    lines.push(...lineupRows(l));
    if (l.coach?.name) lines.push(`👔 ${escapeHtml(l.coach.name)}`);
  }
  return lines.join("\n");
}

/** Jadval monoshirift blokda: o'rin, jamoa, o'yinlar, to'p farqi, ochko; guruhlar bo'lsa — har biri alohida. */
export function standingsText(league: League, table: StandingRow[], favorites: readonly number[]): string {
  const line = (r: StandingRow) => {
    const name = r.shortName.length > 13 ? `${r.shortName.slice(0, 12)}.` : r.shortName;
    const gd = r.goalsFor - r.goalsAgainst;
    return [
      String(r.position).padStart(2),
      `${favorites.includes(r.teamId) ? "*" : " "}${name.padEnd(13)}`,
      String(r.played).padStart(2),
      (gd > 0 ? `+${gd}` : String(gd)).padStart(4),
      String(r.points).padStart(3),
    ].join(" ");
  };
  const head = ` #  ${"Jamoa".padEnd(13)}  O    ±   O'`;
  const groups = [...new Set(table.map((r) => r.group ?? null))];
  const blocks = groups.map((g) => {
    const pre = `<pre>${escapeHtml([head, ...table.filter((r) => (r.group ?? null) === g).map(line)].join("\n"))}</pre>`;
    return g ? `<b>${escapeHtml(g)}</b>\n${pre}` : pre;
  });
  return [
    `<b>${leagueLabel(league)}</b> · turnir jadvali`,
    "",
    blocks.join("\n\n"),
    favorites.length ? "* — sevimli jamoa" : "",
  ]
    .filter(Boolean)
    .join("\n");
}
