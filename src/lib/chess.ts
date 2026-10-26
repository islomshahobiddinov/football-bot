import { and, eq } from "drizzle-orm";
import { sendNotification, type InlineKeyboard } from "./bot";
import { chessGameText, chessRoundText } from "./chess-messages";
import { chessEvents, csCache, db, ensureSchema, kv, users } from "./db";
import { ownerTelegramId } from "./users";

// Lichess broadcast API (rasmiy, bepul, kalitsiz): https://lichess.org/api#tag/Broadcasts
const BASE = "https://lichess.org";
const MINUTE = 60_000;
const SYNC_MS = 2 * MINUTE;
// Elita (5) va kuchli (4) turnirlar doim kuzatiladi; qolganlari — o'zbek shaxmatchisi qatnashsa.
const MIN_TIER = 4;
const UZB = "UZB";
// Shundan kech bilingan tur natijasi yuborilmaydi (masalan server o'chiq bo'lgan bo'lsa).
const ROUND_LATE_MS = 3 * 60 * MINUTE;
const TOP_TTL_MS = 2 * MINUTE;
const PLAYERS_TTL_MS = 6 * 60 * MINUTE;

export type LiPlayer = { name: string; title?: string; rating?: number; fed?: string; fideId?: number };

export type LiTour = {
  id: string;
  name: string;
  slug: string;
  tier?: number;
  url: string;
  dates?: number[];
  info?: { format?: string; location?: string; tc?: string; players?: string };
};

export type LiRound = {
  id: string;
  name: string;
  slug: string;
  url: string;
  startsAt?: number;
  finishedAt?: number;
  finished?: boolean;
  ongoing?: boolean;
};

/** status: "*" — davom etmoqda, "1-0", "0-1", "½-½". */
export type LiGame = { id: string; players: [LiPlayer, LiPlayer]; status: string };

export type LiStanding = LiPlayer & { played?: number; score?: number; rank?: number };

// Lichess 429 qaytarsa, qoidasi bo'yicha bir daqiqa so'rov yuborilmaydi (bitta jarayon ichida).
const limits = ((globalThis as unknown as { lichessLimit?: { until: number } }).lichessLimit ??= { until: 0 });

async function get<T>(path: string): Promise<T> {
  if (Date.now() < limits.until) throw new Error(`Lichess: so'rovlar limiti, kutilmoqda (${path})`);
  const res = await fetch(`${BASE}${path}`, {
    headers: { Accept: "application/json", "User-Agent": "football-bot (Telegram bot)" },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (res.status === 429) limits.until = Date.now() + MINUTE;
  if (!res.ok) throw new Error(`Lichess ${res.status}: ${path}`);
  return (await res.json()) as T;
}

/** Keshlangan so'rov (cs_cache jadvali, "chess:" kalitlari); API ishlamasa — eskisi. */
async function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T | null> {
  const row = await db.query.csCache.findFirst({ where: eq(csCache.key, `chess:${key}`) });
  if (row && Date.now() - row.fetchedAt.getTime() < ttl) return row.data as T;
  try {
    const data = await load();
    const values = { key: `chess:${key}`, data, fetchedAt: new Date() };
    await db.insert(csCache).values(values).onConflictDoUpdate({ target: csCache.key, set: values });
    return data;
  } catch (err) {
    console.warn(`Shaxmat (${key}):`, err);
    return (row?.data as T) ?? null;
  }
}

type Top = { active: { tour: LiTour; round?: LiRound }[]; upcoming: { tour: LiTour; round?: LiRound }[] };

const fetchTop = () => cached("top", TOP_TTL_MS, () => get<Top>("/api/broadcast/top?page=1"));

export const fetchTour = (id: string) =>
  cached(`tour:${id}`, TOP_TTL_MS, () => get<{ tour: LiTour; rounds: LiRound[] }>(`/api/broadcast/${id}`));

export const fetchRound = (id: string) =>
  cached(`round:${id}`, MINUTE, () => get<{ round: LiRound; games: LiGame[] }>(`/api/broadcast/-/-/${id}`));

export const fetchStandings = (tourId: string, ttl = TOP_TTL_MS) =>
  cached(`players:${tourId}`, ttl, () => get<LiStanding[]>(`/broadcast/${tourId}/players`));

export const isUzb = (p: LiPlayer) => p.fed === UZB;

/** Kuzatiladigan faol turnirlar: tier 4–5 yoki o'zbek shaxmatchisi qatnashayotganlar. */
export async function trackedTours(): Promise<{ tour: LiTour; round?: LiRound; uzb: boolean }[]> {
  await ensureSchema();
  const top = await fetchTop();
  const result = [];
  for (const b of top?.active ?? []) {
    // O'yinchilar ro'yxati 6 soat keshlanadi — kam so'rov.
    const players = await fetchStandings(b.tour.id, PLAYERS_TTL_MS);
    const uzb = !!players?.some(isUzb);
    if ((b.tour.tier ?? 0) >= MIN_TIER || uzb) result.push({ ...b, uzb });
  }
  return result;
}

export async function upcomingTours() {
  return ((await fetchTop())?.upcoming ?? []).filter((b) => (b.tour.tier ?? 0) >= MIN_TIER);
}

/** Voqeani bir marta belgilaydi: birinchi marta bo'lsa — true. */
async function claim(key: string) {
  const [row] = await db.insert(chessEvents).values({ key }).onConflictDoNothing().returning({ key: chessEvents.key });
  return !!row;
}

const seen = async (key: string) => !!(await db.query.chessEvents.findFirst({ where: eq(chessEvents.key, key) }));

type ChessEvent =
  | { type: "round"; tour: LiTour; round: LiRound; games: LiGame[]; standings: LiStanding[] }
  | { type: "game"; tour: LiTour; round: LiRound; game: LiGame };

/** Rejalashtiruvchi har daqiqada chaqiradi: 2 daqiqada bir turnirlarni tekshiradi. */
export async function runChess(): Promise<number> {
  await ensureSchema();
  const last = Number((await db.query.kv.findFirst({ where: eq(kv.key, "chessLastSync") }))?.value ?? 0);
  if (Date.now() - last < SYNC_MS) return 0;
  const value = String(Date.now());
  await db.insert(kv).values({ key: "chessLastSync", value }).onConflictDoUpdate({ target: kv.key, set: { value } });
  // Birinchi ishga tushganda yaqinda tugagan turlar yuborilmaydi, faqat belgilanadi.
  const silent = await claim("init");

  const events: ChessEvent[] = [];
  for (const { tour } of await trackedTours()) {
    const data = await fetchTour(tour.id);
    const now = Date.now();
    const rounds = (data?.rounds ?? []).filter(
      (r) => r.ongoing || (r.finished && r.finishedAt && now - r.finishedAt < ROUND_LATE_MS),
    );
    for (const ref of rounds) {
      const round = await fetchRound(ref.id);
      if (!round) continue;
      // O'zbek shaxmatchilari partiyalari: jonli holda ko'rilgan partiya tugashi bilan.
      for (const game of round.games) {
        if (!game.players.some(isUzb)) continue;
        const key = `${ref.id}/${game.id}`;
        if (game.status === "*") await claim(`live:${key}`);
        else if ((await seen(`live:${key}`)) && (await claim(`game:${key}`)) && !silent) {
          events.push({ type: "game", tour: data!.tour, round: ref, game });
        }
      }
      if (ref.finished && (await claim(`round:${ref.id}`)) && !silent) {
        const standings = (await fetchStandings(tour.id, 0)) ?? [];
        events.push({ type: "round", tour: data!.tour, round: ref, games: round.games, standings });
      }
    }
  }
  if (!events.length) return 0;

  const owner = ownerTelegramId();
  const list = await db
    .select()
    .from(users)
    .where(and(eq(users.blocked, false), owner ? eq(users.telegramId, owner) : undefined));
  const keyboard: InlineKeyboard = [[{ text: "♟ Shaxmat turnirlari", callback_data: "chl" }]];
  let sent = 0;
  for (const user of list) {
    for (const e of events) {
      if (e.type === "round" ? !user.chessRounds : !user.chessUzb) continue;
      const text = e.type === "round" ? chessRoundText(e.tour, e.round, e.games, e.standings) : chessGameText(e.tour, e.round, e.game);
      const result = await sendNotification(user.telegramId, text, keyboard);
      if (result === "ok") sent++;
      if (result === "blocked") {
        await db.update(users).set({ blocked: true }).where(eq(users.id, user.id));
        break;
      }
      await new Promise((r) => setTimeout(r, 40));
    }
  }
  return sent;
}
