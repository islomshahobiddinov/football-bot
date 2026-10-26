import type { CsMatch } from "./db";

// bo3.gg ochiq (norasmiy, kalitsiz) API'si: PandaScore bepul tarifi bermaydigan xarita nomlari va
// raundlar hisobi shu yerdan olinadi. O'yin boshlanish vaqti va jamoa nomlari bo'yicha topiladi.
// Ishlamasa yoki topilmasa — xabarlar xarita nomisiz ketadi. O'chirish: CS_MAP_NAMES=false.
const BASE = "https://api.bo3.gg/api/v1";
const LIST_TTL_MS = 60_000;
// CS2 o'yinlari jadvaldan ancha kechikib boshlanishi mumkin.
const MAX_SHIFT_MS = 6 * 3_600_000;

type BoMatch = {
  id: number;
  start_date: string;
  status: string;
  team1?: { name: string } | null;
  team2?: { name: string } | null;
};

type BoGame = {
  number: number;
  map_name: string | null;
  status: string;
  winner_clan_name: string | null;
  winner_clan_score: number | null;
  loser_clan_score: number | null;
};

export type MapInfo = {
  /** "Mirage". */
  map: string | null;
  /** Raundlar: [1-jamoa, 2-jamoa] (PandaScore tartibida); xarita tugamagan bo'lsa — null. */
  rounds: [number, number] | null;
};

const cache = ((globalThis as unknown as { boCache?: BoCache }).boCache ??= { list: null, ids: new Map() });
type BoCache = {
  list: { at: number; data: BoMatch[] } | null;
  /** PandaScore o'yini id → bo3.gg o'yini id. */
  ids: Map<number, number>;
};

export function mapNamesEnabled() {
  return process.env.CS_MAP_NAMES !== "false";
}

async function get<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${BASE}${path}`, {
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 (football-bot)" },
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return ((await res.json()) as { results: T }).results;
  } catch (err) {
    console.warn(`bo3.gg ${path.split("?")[0]}:`, err);
    return null;
  }
}

/** Jonli va so'nggi ~1 sutkada tugagan o'yinlar (bitta so'rov, 1 daqiqa kesh). */
async function recentMatches() {
  if (cache.list && Date.now() - cache.list.at < LIST_TTL_MS) return cache.list.data;
  const data = await get<BoMatch[]>(
    "/matches?filter[matches.status][in]=current,finished&sort=-start_date&with=teams&page[limit]=50",
  );
  if (data) cache.list = { at: Date.now(), data };
  return data;
}

const STOP_WORDS = new Set(["team", "the", "esports", "esport", "gaming", "clan", "club", "gg", "academy"]);

function words(name: string) {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

const tokens = (name: string) => words(name).filter((t) => !STOP_WORDS.has(t));

/** Ikki jamoa nomi qanchalik o'xshash (0 — umuman emas). */
function similarity(a: string, b: string) {
  // "TheMongolz" va "The MongolZ", "Aurora Gaming" va "Aurora" — bo'sh joylarsiz solishtiriladi.
  const ca = words(a).join("");
  const cb = words(b).join("");
  if (ca && ca === cb) return 3;
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.join("") && ta.join("") === tb.join("")) return 3;
  const [sa, sb] = [ta.join(""), tb.join("")];
  if (Math.min(sa.length, sb.length) >= 4 && (ca.includes(sb) || cb.includes(sa))) return 2;
  return ta.filter((x) => tb.some((y) => x === y || (x.length >= 4 && y.length >= 4 && (x.startsWith(y) || y.startsWith(x))))).length;
}

async function findMatch(m: MatchRef) {
  if (cache.ids.has(m.id)) return cache.ids.get(m.id)!;
  const list = await recentMatches();
  if (!list) return null;
  const kickoff = m.kickoff.getTime();
  let best: { id: number; score: number } | null = null;
  for (const b of list) {
    if (!b.team1 || !b.team2 || Math.abs(new Date(b.start_date).getTime() - kickoff) > MAX_SHIFT_MS) continue;
    for (const swapped of [false, true]) {
      const [x, y] = swapped ? [b.team2, b.team1] : [b.team1, b.team2];
      const s1 = similarity(m.team1Name, x.name);
      const s2 = similarity(m.team2Name, y.name);
      if (s1 && s2 && (!best || s1 + s2 > best.score)) best = { id: b.id, score: s1 + s2 };
    }
  }
  // Topilmagani eslab qolinmaydi: o'yin ro'yxatga keyinroq qo'shilishi mumkin.
  if (best) cache.ids.set(m.id, best.id);
  else console.warn(`bo3.gg: o'yin topilmadi (${m.team1Name} – ${m.team2Name})`);
  return best?.id ?? null;
}

/** "de_mirage" → "Mirage", "de_dust2" → "Dust2". */
function mapTitle(name: string | null) {
  if (!name) return null;
  const base = name.replace(/^(de|cs)_/, "");
  return base.charAt(0).toUpperCase() + base.slice(1);
}

type MatchRef = Pick<CsMatch, "id" | "kickoff" | "team1Id" | "team2Id" | "team1Name" | "team2Name" | "games">;

/** Xaritalar (tartib raqami → nom va raundlar). Topilmasa yoki o'chirilgan bo'lsa — bo'sh. */
export async function csMapInfo(m: MatchRef): Promise<Map<number, MapInfo>> {
  const result = new Map<number, MapInfo>();
  if (!mapNamesEnabled() || m.team1Id === null || m.team2Id === null) return result;
  // Ro'yxatda faqat so'nggi ~1 sutka o'yinlari bor.
  if (Date.now() - m.kickoff.getTime() > MAX_SHIFT_MS + 86_400_000) return result;
  const id = await findMatch(m);
  if (!id) return result;
  const games = await get<BoGame[]>(`/games?filter[games.match_id][eq]=${id}`);
  for (const g of games ?? []) {
    let rounds: MapInfo["rounds"] = null;
    if (g.status === "finished" && g.winner_clan_score !== null && g.loser_clan_score !== null) {
      // G'olib PandaScore'dan (aniqroq), bo'lmasa — bo3.gg'dagi nom bo'yicha.
      const ps = m.games.find((x) => x.position === g.number)?.winnerId;
      const team1Won =
        ps != null
          ? ps === m.team1Id
          : similarity(m.team1Name, g.winner_clan_name ?? "") >= similarity(m.team2Name, g.winner_clan_name ?? "");
      rounds = team1Won ? [g.winner_clan_score, g.loser_clan_score] : [g.loser_clan_score, g.winner_clan_score];
    }
    result.set(g.number, { map: mapTitle(g.map_name), rounds });
  }
  return result;
}
