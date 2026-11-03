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
  competition: { code: string; name?: string };
  homeTeam: ApiTeam;
  awayTeam: ApiTeam;
  score: {
    winner?: "HOME_TEAM" | "AWAY_TEAM" | "DRAW" | null;
    fullTime: { home: number | null; away: number | null };
  };
};

export type ApiTeamDetails = ApiTeam & {
  area?: { name?: string | null } | null;
  founded: number | null;
  venue: string | null;
  clubColors: string | null;
  website: string | null;
  runningCompetitions?: { code: string; name: string }[];
  coach?: { name: string | null; nationality: string | null } | null;
  /** Pozitsiya: "Goalkeeper", "Defence", "Midfield", "Offence" (yoki aniqroq: "Centre-Back"). */
  squad?: {
    id: number;
    name: string;
    position: string | null;
    dateOfBirth: string | null;
    nationality: string | null;
    shirtNumber?: number | null;
  }[];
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

/** Jamoa: ma'lumotlar, murabbiy va tarkib. */
export async function fetchTeam(id: number) {
  return get<ApiTeamDetails>(`/teams/${id}`);
}

/** Jamoaning oraliqdagi tugagan o'yinlari (barcha turnirlar, bepul tarif qamraganlari). */
export async function fetchTeamMatches(id: number, from: Date, to: Date) {
  const query = new URLSearchParams({ status: "FINISHED", dateFrom: utcDay(from), dateTo: utcDay(to) });
  const data = await get<{ matches: ApiMatch[] }>(`/teams/${id}/matches?${query}`);
  return data.matches;
}

export async function fetchStandings(league: League) {
  const data = await get<{ standings: ApiStanding[] }>(`/competitions/${league}/standings`);
  return data.standings.find((s) => s.type === "TOTAL") ?? data.standings[0] ?? null;
}
