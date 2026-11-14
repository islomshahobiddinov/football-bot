import type { League, Match } from "./db";

// API-Football v3 (api-sports.io): https://www.api-football.com/documentation-v3
// Tugagan o'yin tafsilotlari (gollar, kartochkalar, statistika) shu yerdan olinadi —
// football-data.org bepul tarifida ular yo'q. Bepul tarif: kuniga 100 ta so'rov.
const BASE = "https://v3.football.api-sports.io";

const LEAGUE_IDS: Record<League, number> = { PL: 39, PD: 140, SA: 135, BL1: 78, FL1: 61, CL: 2, EL: 3, ECL: 848, ACL: 17, UNL: 5 };

type AfTeam = { id: number; name: string };

type AfFixture = {
  fixture: { id: number; timestamp: number; status: { short: string } };
  league: { id: number };
  teams: { home: AfTeam; away: AfTeam };
  goals: { home: number | null; away: number | null };
  score: {
    halftime: { home: number | null; away: number | null };
    extratime: { home: number | null; away: number | null };
    penalty: { home: number | null; away: number | null };
  };
};

export type AfEvent = {
  time: { elapsed: number; extra: number | null };
  team: AfTeam;
  player: { name: string | null };
  assist: { name: string | null };
  type: string;
  detail: string;
  comments: string | null;
};

type AfStat = { type: string; value: number | string | null };

type AfFixtureDetails = AfFixture & {
  events?: AfEvent[];
  statistics?: { team: AfTeam; statistics: AfStat[] }[];
  players?: {
    team: AfTeam;
    players: {
      player: { name: string };
      statistics: {
        games: { rating: string | null; minutes: number | null; substitute: boolean | null };
        goals: { total: number | null; assists: number | null };
      }[];
    }[];
  }[];
};

/** O'yinchi bahosi (API-Football reytingi, 0–10). */
export type PlayerRating = {
  name: string;
  rating: number;
  minutes: number | null;
  substitute: boolean;
  goals: number;
  assists: number;
};

export type MatchDetails = {
  homeId: number;
  /** Asosiy va qo'shimcha vaqt hisobi (penaltilarsiz). */
  goals: { home: number | null; away: number | null };
  halfTime: { home: number | null; away: number | null };
  penalties: { home: number | null; away: number | null } | null;
  events: AfEvent[];
  /** Statistika turi ("Ball Possession", "Total Shots", ...) → [uy, mehmon]. */
  stats: Map<string, [AfStat["value"], AfStat["value"]]>;
  best: { name: string; team: string; rating: number } | null;
  /** Maydonga tushgan va baho olgan o'yinchilar, eng yuqori bahodan boshlab. */
  ratings: { home: PlayerRating[]; away: PlayerRating[] };
};

/** Statistika turlari (API-Football nomi → o'zbekcha), ko'rsatish tartibida. */
export const STAT_ROWS: [type: string, label: string][] = [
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

export const eventMinute = (e: AfEvent) => `${e.time.elapsed}${e.time.extra ? `+${e.time.extra}` : ""}'`;

/**
 * Gollar (penaltilar seriyasisiz) hisob o'zgarishi bilan. API avtogolni qaysi jamoaga yozishi aniq
 * emas, shuning uchun ikkala talqin yakuniy hisob bilan tekshiriladi; hech biri mos kelmasa hisob — null.
 */
export function goalTimeline(d: MatchDetails): { event: AfEvent; forHome: boolean; score: string | null }[] {
  const goals = d.events.filter(
    (e) => e.type === "Goal" && e.detail !== "Missed Penalty" && e.comments !== "Penalty Shootout",
  );
  const run = (flipOwn: boolean) => {
    let home = 0;
    let away = 0;
    const list = goals.map((event) => {
      const forHome = (event.team.id === d.homeId) !== (flipOwn && event.detail === "Own Goal");
      if (forHome) home++;
      else away++;
      return { event, forHome, score: `${home}:${away}` as string | null };
    });
    return home === d.goals.home && away === d.goals.away ? list : null;
  };
  return (
    run(false) ??
    run(true) ??
    goals.map((event) => ({
      event,
      // Avtogol — raqib jamoa foydasiga (taxminan).
      forHome: (event.team.id === d.homeId) !== (event.detail === "Own Goal"),
      score: null,
    }))
  );
}

const LIST_TTL_MS = 30 * 60_000;

// Kunlik limitni tejash uchun (bitta jarayon ichida): football-data id → API-Football id
// va ligalarning kunlik o'yinlar ro'yxati.
const cache = ((globalThis as unknown as { afCache?: AfCache }).afCache ??= {
  ids: new Map(),
  lists: new Map(),
});
type AfCache = {
  ids: Map<number, number>;
  lists: Map<string, { at: number; list: AfFixture[] }>;
};

export function apiFootballEnabled() {
  return !!process.env.API_FOOTBALL_KEY;
}

async function get<T>(path: string): Promise<T[] | null> {
  const key = process.env.API_FOOTBALL_KEY;
  if (!key) return null;
  try {
    const res = await fetch(`${BASE}${path}`, {
      headers: { "x-apisports-key": key },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { errors: unknown; response: T[] };
    // Xatolar (limit, tarif cheklovi) 200 javob ichida keladi.
    const errors = data.errors && Object.keys(data.errors).length ? data.errors : null;
    if (errors) throw new Error(JSON.stringify(errors));
    return data.response;
  } catch (err) {
    console.warn(`API-Football ${path}:`, err);
    return null;
  }
}

const STOP_WORDS = new Set(["fc", "cf", "ac", "afc", "as", "ssc", "sc", "sv", "vfb", "vfl", "tsg", "rc", "ogc", "us", "cd", "ud", "rcd", "de", "1"]);

function nameTokens(name: string) {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

/** Ikki nom qanchalik o'xshash: umumiy (yoki bir xil boshlanadigan) so'zlar soni. */
function similarity(a: string, b: string) {
  const tb = nameTokens(b);
  return nameTokens(a).filter((x) => tb.some((y) => x.startsWith(y.slice(0, 4)) || y.startsWith(x.slice(0, 4)))).length;
}

/**
 * football-data.org o'yinini API-Football'dagi o'yinga moslaydi: boshlanish vaqti,
 * yakuniy hisob va jamoa nomlari bo'yicha. `names` — jamoalarning to'liq nomlari (bo'lsa).
 */
async function findFixtureId(m: Match, names: { home: string; away: string }) {
  const known = cache.ids.get(m.id);
  if (known) return known;
  // Bepul tarif `league` + `season` so'rovini joriy mavsum uchun bermaydi ("Free plans do not
  // have access to this season"), sana bo'yicha barcha o'yinlar ro'yxati esa ochiq. Ro'yxat
  // bir kunning hamma o'yinlari uchun qayta ishlatiladi.
  const path = `/fixtures?date=${m.kickoff.toISOString().slice(0, 10)}`;
  const listed = cache.lists.get(path);
  let list: AfFixture[] | null = listed && Date.now() - listed.at < LIST_TTL_MS ? listed.list : null;
  if (!list) {
    list = await get<AfFixture>(path);
    if (list) cache.lists.set(path, { at: Date.now(), list });
  }
  if (!list) return null;
  const kickoff = m.kickoff.getTime() / 1000;
  const candidates = list.filter(
    (f) => f.league.id === LEAGUE_IDS[m.league] && Math.abs(f.fixture.timestamp - kickoff) <= 20 * 60,
  );
  // Ro'yxat keshdan bo'lsa hisob eskirgan bo'lishi mumkin: u faqat qo'shimcha belgi.
  const sameScore = (f: AfFixture) =>
    m.homeScore !== null && f.goals.home === m.homeScore && f.goals.away === m.awayScore ? 1 : 0;
  const scored = candidates
    .map((f) => ({
      id: f.fixture.id,
      score:
        2 * (similarity(names.home, f.teams.home.name) + similarity(names.away, f.teams.away.name)) +
        sameScore(f),
    }))
    .sort((a, b) => b.score - a.score);
  const id = candidates.length === 1 || scored[0]?.score ? scored[0].id : null;
  if (id) cache.ids.set(m.id, id);
  else console.warn(`API-Football: o'yin topilmadi (${m.homeName} – ${m.awayName})`);
  return id;
}

export type LineupPlayer = { name: string; number: number | null; pos: string | null; grid: string | null };

export type Lineup = {
  team: AfTeam;
  formation: string | null;
  startXI: { player: LineupPlayer }[];
  coach: { name: string | null } | null;
};

/** Tarkiblar: hali e'lon qilinmagan bo'lsa yoki API ishlamasa — null. */
export async function fetchLineups(
  m: Match,
  names: { home: string; away: string },
): Promise<{ home: Lineup; away: Lineup } | null> {
  if (!apiFootballEnabled()) return null;
  const id = await findFixtureId(m, names);
  if (!id) return null;
  const list = await get<Lineup>(`/fixtures/lineups?fixture=${id}`);
  const full = list?.filter((l) => l.startXI.length >= 11);
  if (!full || full.length < 2) return null;
  const [first, second] = full;
  // API tartibi uy/mehmon bo'yicha bo'lishi kafolatlanmagan — nomlar bilan solishtiriladi.
  const swap = similarity(names.home, second.team.name) > similarity(names.home, first.team.name);
  return swap ? { home: second, away: first } : { home: first, away: second };
}

/** Tugagan o'yin tafsilotlari; topilmasa yoki API ishlamasa — null (xabar oddiy ko'rinishda ketadi). */
export async function fetchMatchDetails(
  m: Match,
  names: { home: string; away: string },
): Promise<MatchDetails | null> {
  if (!apiFootballEnabled()) return null;
  const id = await findFixtureId(m, names);
  if (!id) return null;
  const [f] = (await get<AfFixtureDetails>(`/fixtures?id=${id}`)) ?? [];
  if (!f) return null;

  const homeId = f.teams.home.id;
  const stats = new Map<string, [AfStat["value"], AfStat["value"]]>();
  const home = f.statistics?.find((s) => s.team.id === homeId)?.statistics ?? [];
  const away = f.statistics?.find((s) => s.team.id !== homeId)?.statistics ?? [];
  for (const s of home) stats.set(s.type, [s.value, away.find((a) => a.type === s.type)?.value ?? null]);

  let best: MatchDetails["best"] = null;
  const ratings: MatchDetails["ratings"] = { home: [], away: [] };
  for (const side of f.players ?? []) {
    for (const p of side.players) {
      const s = p.statistics[0];
      const rating = Number(s?.games.rating);
      if (!rating) continue;
      if (!best || rating > best.rating) best = { name: p.player.name, team: side.team.name, rating };
      ratings[side.team.id === homeId ? "home" : "away"].push({
        name: p.player.name,
        rating,
        minutes: s.games.minutes,
        substitute: !!s.games.substitute,
        goals: s.goals.total ?? 0,
        assists: s.goals.assists ?? 0,
      });
    }
  }
  ratings.home.sort((a, b) => b.rating - a.rating);
  ratings.away.sort((a, b) => b.rating - a.rating);

  const pen = f.score.penalty;
  return {
    homeId,
    goals: f.goals,
    halfTime: f.score.halftime,
    penalties: pen.home !== null && pen.away !== null ? pen : null,
    events: f.events ?? [],
    stats,
    best,
    ratings,
  };
}
