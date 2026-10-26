// PandaScore REST API: https://developers.pandascore.co — CS2 uchun "/csgo/" prefiksi.
// Bepul tarif: o'yinlar, turnirlar, jadvallar (soatiga 1000 ta so'rov).
const BASE = "https://api.pandascore.co";
const MAX_PER_HOUR = 900;
const PER_PAGE = 100;

export type PsTeam = {
  id: number;
  name: string;
  acronym: string | null;
  image_url: string | null;
  location: string | null;
};

export type PsGame = {
  id: number;
  position: number;
  status: string;
  winner: { id: number | null } | null;
  map?: { name: string | null } | null;
};

export type PsTournament = {
  id: number;
  name: string;
  tier: string | null;
  begin_at: string | null;
  end_at: string | null;
  prizepool: string | null;
  region?: string | null;
  winner_id: number | null;
  has_bracket?: boolean;
  league: { id: number; name: string; image_url: string | null };
  serie: { id: number; name: string | null; full_name: string | null; year: number | null };
};

export type PsMatch = {
  id: number;
  name: string;
  status: string;
  scheduled_at: string | null;
  begin_at: string | null;
  end_at: string | null;
  number_of_games: number;
  forfeit: boolean;
  opponents: { opponent: PsTeam }[];
  results: { team_id: number; score: number }[];
  winner_id: number | null;
  games: PsGame[];
  league: PsTournament["league"];
  serie: PsTournament["serie"];
  tournament: Omit<PsTournament, "league" | "serie">;
  streams_list?: { raw_url: string; language: string; main: boolean; official: boolean }[];
};

export type PsStanding = {
  rank: number;
  team: PsTeam;
  // Guruh bosqichi:
  wins?: number;
  losses?: number;
  ties?: number;
  total?: number;
  game_wins?: number;
  game_losses?: number;
  // Pley-off (bracket):
  last_match?: { id: number; status: string; winner_id: number | null } | null;
};

const globalForPs = globalThis as unknown as { psCalls?: number[] };

/** Soatlik limitdan oshmaslik uchun (bitta jarayon ichida). */
function track() {
  const calls = (globalForPs.psCalls ??= []);
  const now = Date.now();
  while (calls.length && now - calls[0] > 3_600_000) calls.shift();
  if (calls.length >= MAX_PER_HOUR) throw new Error("PandaScore: soatlik so'rovlar limiti tugadi");
  calls.push(now);
}

export function csEnabled() {
  return !!process.env.PANDASCORE_TOKEN;
}

async function get<T>(path: string, params: Record<string, string | number> = {}): Promise<T> {
  const token = process.env.PANDASCORE_TOKEN;
  if (!token) throw new Error("Serverda PANDASCORE_TOKEN sozlanmagan");
  track();
  const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const res = await fetch(`${BASE}${path}${query.size ? `?${query}` : ""}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`PandaScore ${res.status}: ${body.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

/** Barcha sahifalar (`maxPages` gacha). */
async function getAll<T>(path: string, params: Record<string, string | number>, maxPages: number) {
  const all: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const list = await get<T[]>(path, { ...params, per_page: PER_PAGE, page });
    all.push(...list);
    if (list.length < PER_PAGE) break;
  }
  return all;
}

/** Oraliqda rejalashtirilgan barcha CS2 o'yinlari (barcha darajalar — saralash chaqiruvchida). */
export function fetchCsMatches(from: Date, to: Date) {
  return getAll<PsMatch>(
    "/csgo/matches",
    { "range[scheduled_at]": `${from.toISOString()},${to.toISOString()}`, sort: "scheduled_at" },
    25,
  );
}

export function fetchCsMatchesByIds(ids: number[]) {
  return get<PsMatch[]>("/csgo/matches", { "filter[id]": ids.join(","), per_page: PER_PAGE });
}

export async function fetchCsTournaments() {
  const [running, upcoming, past] = await Promise.all([
    get<PsTournament[]>("/csgo/tournaments/running", { per_page: PER_PAGE }),
    get<PsTournament[]>("/csgo/tournaments/upcoming", { per_page: PER_PAGE, sort: "begin_at" }),
    get<PsTournament[]>("/csgo/tournaments/past", { per_page: PER_PAGE, sort: "-end_at" }),
  ]);
  return { running, upcoming, past };
}

export async function fetchCsTournament(id: number) {
  const [tournament, standings, matches] = await Promise.all([
    get<PsTournament>(`/tournaments/${id}`),
    // Ba'zi turnirlarda jadval bo'lmaydi (masalan showmatch) — bo'sh ro'yxat.
    get<PsStanding[]>(`/tournaments/${id}/standings`, { per_page: PER_PAGE }).catch(() => []),
    getAll<PsMatch>(`/tournaments/${id}/matches`, { sort: "scheduled_at" }, 3),
  ]);
  return { tournament, standings, matches };
}

/** Jamoaning so'nggi tugagan o'yinlari (yangilari birinchi). */
export function fetchCsTeamResults(teamId: number, limit = 30) {
  return get<PsMatch[]>("/csgo/matches/past", {
    "filter[opponent_id]": teamId,
    sort: "-scheduled_at",
    per_page: limit,
  });
}

export function fetchCsTeam(teamId: number) {
  return get<PsTeam>(`/teams/${teamId}`);
}
