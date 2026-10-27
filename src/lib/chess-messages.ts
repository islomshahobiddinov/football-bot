import { escapeHtml } from "./bot";
import type { LiGame, LiPlayer, LiRound, LiStanding, LiTour } from "./chess";
import { fedFlag, formatDate, formatDay, formatTime } from "./format";

// Ro'yxatda shuncha partiya ko'rsatiladi (ochiq turnirlarda yuzlab bo'ladi); o'zbeklar partiyalari doim.
const MAX_BOARDS = 12;
const MAX_STANDINGS = 12;

/** "Round 3" → "3-tur", boshqa nomlar o'zgarishsiz ("Tiebreaks", "Final"). */
export function roundLabel(name: string) {
  const n = name.match(/^Round\s+(\d+)(?:\.(\d+))?$/i);
  if (!n) return name;
  return n[2] ? `${n[1]}-tur, ${n[2]}-partiya` : `${n[1]}-tur`;
}

/** "Vokhidov, Shamsiddin" → "🇺🇿 Vokhidov" (federatsiya bayrog'i bilan). */
export function playerName(p: LiPlayer) {
  const surname = p.name.split(",")[0].trim() || p.name;
  const flag = fedFlag(p.fed);
  return `${flag ? `${flag} ` : ""}${escapeHtml(surname)}`;
}

const RESULT: Record<string, string> = { "1-0": "1–0", "0-1": "0–1", "½-½": "½–½" };

/** "<b>Dubov</b> 1–0 Smirnov"; jonli — "Dubov · Smirnov ⏳". */
export function gameLine(g: LiGame, ratings = false) {
  const [white, black] = g.players;
  const name = (p: LiPlayer, won: boolean) => {
    const text = `${playerName(p)}${ratings && p.rating ? ` (${p.rating})` : ""}`;
    return won ? `<b>${text}</b>` : text;
  };
  if (g.status === "*") return `${name(white, false)} – ${name(black, false)} ⏳`;
  return `${name(white, g.status === "1-0")} ${RESULT[g.status] ?? g.status} ${name(black, g.status === "0-1")}`;
}

const score = (s: number | undefined) => (s === undefined ? "0" : String(s).replace(".5", "½").replace(/^0½$/, "½"));

/** Jadval monoshirift blokda: o'rin, ism, ochko / o'yinlar, reyting. */
export function standingsBlock(rows: LiStanding[], limit = MAX_STANDINGS) {
  const sorted = [...rows].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999)).slice(0, limit);
  const body = sorted.map((p, i) => {
    const surname = p.name.split(",")[0].trim();
    const name = surname.length > 14 ? `${surname.slice(0, 13)}.` : surname;
    const mark = p.fed === "UZB" ? "*" : " ";
    return [
      String(p.rank ?? i + 1).padStart(2),
      `${mark}${name.padEnd(14)}`,
      `${score(p.score)}/${p.played ?? 0}`.padStart(6),
      String(p.rating ?? "").padStart(5),
    ].join(" ");
  });
  const head = ` #  ${"O'yinchi".padEnd(14)}  Ochko  Reyt`;
  const note = sorted.some((p) => p.fed === "UZB") ? "\n* — oʻzbek shaxmatchisi" : "";
  return `<pre>${escapeHtml([head, ...body].join("\n"))}</pre>${note}`;
}

/** Ko'rsatiladigan partiyalar: birinchi doskalar va o'zbeklar ishtirokidagilar. */
function pickGames(games: LiGame[]) {
  const shown = games.filter((g, i) => i < MAX_BOARDS || g.players.some((p) => p.fed === "UZB"));
  return { shown, hidden: games.length - shown.length };
}

/** "Tur yakunlandi" xabari: natijalar va peshqadamlar. */
export function chessRoundText(tour: LiTour, round: LiRound, games: LiGame[], standings: LiStanding[]) {
  const { shown, hidden } = pickGames(games);
  const lines = [`♟ <b>${escapeHtml(tour.name)}</b>`, `🏁 ${escapeHtml(roundLabel(round.name))} yakunlandi`, ""];
  lines.push(...shown.map((g) => gameLine(g)));
  if (hidden > 0) lines.push(`… yana ${hidden} ta partiya`);
  if (standings.some((p) => p.played)) lines.push("", "📊 <b>Turnir jadvali</b>", standingsBlock(standings, 8));
  lines.push("", `<a href="${escapeHtml(round.url)}">Lichess'da ko'rish</a>`);
  return lines.join("\n");
}

/** O'zbek shaxmatchisi partiyasi tugadi. */
export function chessGameText(tour: LiTour, round: LiRound, game: LiGame) {
  const [white, black] = game.players;
  const uzWhite = white.fed === "UZB";
  const uzBlack = black.fed === "UZB";
  let head: string;
  if (uzWhite && uzBlack) head = "🇺🇿 Oʻzbek shaxmatchilari oʻzaro bellashdi";
  else {
    const uz = uzWhite ? white : black;
    const won = (uzWhite && game.status === "1-0") || (uzBlack && game.status === "0-1");
    const lost = (uzWhite && game.status === "0-1") || (uzBlack && game.status === "1-0");
    const name = playerName({ ...uz, fed: undefined });
    head = won ? `🇺🇿 ${name} gʻalaba qozondi! 🎉` : lost ? `🇺🇿 ${name} magʻlub boʻldi` : `🇺🇿 ${name} — durang`;
  }
  return [
    `♟ <b>${head}</b>`,
    `${escapeHtml(tour.name)} · ${escapeHtml(roundLabel(round.name))}`,
    "",
    gameLine(game, true),
    "",
    `<a href="${escapeHtml(round.url)}/${escapeHtml(game.id)}">Partiyani koʻrish</a>`,
  ].join("\n");
}

/** Turnir sanalari: "26.10 – 03.11". */
export function tourDates(tour: LiTour) {
  const [from, to] = tour.dates ?? [];
  if (!from) return "";
  return to && to !== from ? `${formatDate(from)} – ${formatDate(to)}` : formatDate(from);
}

/** Keyingi tur boshlanishi: "Ertaga 15:15". */
export const roundStart = (r: LiRound) => (r.startsAt ? `${formatDay(r.startsAt)} ${formatTime(r.startsAt)}` : "");
