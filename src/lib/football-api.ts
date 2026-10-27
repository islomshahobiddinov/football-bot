import type { League } from "./db";

// football-data.org v4: https://www.football-data.org/documentation/api
const BASE = "https://api.football-data.org/v4";
// Bepul tarif: daqiqasiga 10 ta so'rov.
const MAX_PER_MINUTE = 9;

export type ApiTeam = {
  id: number | null;
  name: string | null;
  shortName: string | null;
  tla: string | null;
  crest: string | null;
};

export type ApiMatch = {
  id: number;
  utcDate: string;
  status: string;
  matchday: number | null;
  competition: { code: string };
  homeTeam: ApiTeam;
  awayTeam: ApiTeam;
  score: { fullTime: { home: number | null; away: number | null } };
};

export type ApiStanding = {
  type: string;
  table: {
    position: number;
    team: ApiTeam & { id: number };
    playedGames: number;
    form: string | null;
    won: number;
    draw: number;
    lost: number;
    points: number;
    goalsFor: number;
    goalsAgainst: number;
  }[];
};

const globalForApi = globalThis as unknown as { fdCalls?: number[] };

/** So'rovlar chegarasidan oshmaslik uchun kerak bo'lsa kutadi (bitta jarayon ichida). */
async function throttle() {
  const calls = (globalForApi.fdCalls ??= []);
  for (;;) {
    const now = Date.now();
    while (calls.length && now - calls[0] > 60_000) calls.shift();
    if (calls.length < MAX_PER_MINUTE) {
      calls.push(now);
      return;
    }
    await new Promise((r) => setTimeout(r, 60_000 - (now - calls[0]) + 100));
  }
}

async function get<T>(path: string): Promise<T> {
  const token = process.env.FOOTBALL_DATA_TOKEN;
  if (!token) throw new Error("Serverda FOOTBALL_DATA_TOKEN sozlanmagan");
  await throttle();
  const res = await fetch(`${BASE}${path}`, {
    headers: { "X-Auth-Token": token },
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`football-data ${res.status}: ${body.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

/** "2026-10-25" — API sanalari UTC bo'yicha. */
const utcDay = (d: Date) => d.toISOString().slice(0, 10);

/** Berilgan oraliqdagi (UTC kunlar, ikkala chet ham) barcha ligalar o'yinlari. */
export async function fetchMatches(leagues: readonly League[], from: Date, to: Date) {
  const query = new URLSearchParams({
    competitions: leagues.join(","),
    dateFrom: utcDay(from),
    dateTo: utcDay(to),
  });
  const data = await get<{ matches: ApiMatch[] }>(`/matches?${query}`);
  return data.matches;
}

/** Turnir jamoalari davlati bilan (area — "Portugal"). */
export async function fetchCompetitionTeams(league: League) {
  const data = await get<{ teams: (ApiTeam & { area?: { name?: string | null } | null })[] }>(
    `/competitions/${league}/teams`,
  );
  return data.teams;
}

export async function fetchStandings(league: League) {
  const data = await get<{ standings: ApiStanding[] }>(`/competitions/${league}/standings`);
  return data.standings.find((s) => s.type === "TOTAL") ?? data.standings[0] ?? null;
}
