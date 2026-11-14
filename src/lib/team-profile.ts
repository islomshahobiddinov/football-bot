import { and, asc, eq, gte, notInArray, or } from "drizzle-orm";
import { csCache, db, ensureSchema, LEAGUES, matches, teams, type League, type Team } from "./db";
import {
  ESPN_ID_OFFSET,
  espnLogo,
  fetchEspnRoster,
  fetchEspnTeamSchedule,
  type EspnScheduleEvent,
} from "./espn-football";
import { fetchTeam, fetchTeamMatches, type ApiMatch } from "./football-api";
import { addDays, DAY_MS, FINISHED_STATUSES, LEAGUE_INFO, OFF_STATUSES } from "./format";
import { getStandings, teamCrests } from "./matches";
import type { PlayerPosition, SquadPlayer, TeamGame, TeamProfile } from "./types";

const PROFILE_TTL_MS = 30 * 60_000;
const RECENT_LIMIT = 10;
const UPCOMING_LIMIT = 3;
// football-data.org'da jamoaning tugagan o'yinlari shu oraliqdan olinadi.
const RECENT_DAYS = 90;

/** API'dan keladigan va keshlanadigan qism (jadval va kelgusi o'yinlar — bazadan, har safar). */
type ProfileData = Pick<TeamProfile, "team" | "squad" | "recent">;

const POSITION_ORDER: PlayerPosition[] = ["GK", "DF", "MF", "FW"];

/** "Goalkeeper", "Centre-Back", "Attacking Midfield", "Offence", "Forward" → GK / DF / MF / FW. */
function positionOf(raw: string | null | undefined): PlayerPosition | null {
  const p = raw?.toLowerCase() ?? "";
  if (p.includes("keeper")) return "GK";
  if (p.includes("midfield")) return "MF";
  if (/back|defen/.test(p)) return "DF";
  if (/forward|offence|attack|wing|striker/.test(p)) return "FW";
  return null;
}

const ageOf = (dateOfBirth: string | null) =>
  dateOfBirth ? Math.floor((Date.now() - Date.parse(dateOfBirth)) / (365.25 * DAY_MS)) : null;

function sortSquad(squad: SquadPlayer[]) {
  const rank = (p: SquadPlayer) => (p.position ? POSITION_ORDER.indexOf(p.position) : POSITION_ORDER.length);
  return squad.sort(
    (a, b) => rank(a) - rank(b) || (a.number ?? 999) - (b.number ?? 999) || a.name.localeCompare(b.name),
  );
}

function resultOf(goalsFor: number | null, goalsAgainst: number | null, won: boolean | null): TeamGame["result"] {
  if (won !== null) return won ? "W" : "L";
  if (goalsFor === null || goalsAgainst === null) return null;
  return goalsFor > goalsAgainst ? "W" : goalsFor < goalsAgainst ? "L" : "D";
}

// ---- football-data.org (top-5 chempionat va Chempionlar ligasi jamoalari) ------

function fdGame(m: ApiMatch, teamId: number): TeamGame {
  const home = m.homeTeam.id === teamId;
  const opponent = home ? m.awayTeam : m.homeTeam;
  const goalsFor = home ? m.score.fullTime.home : m.score.fullTime.away;
  const goalsAgainst = home ? m.score.fullTime.away : m.score.fullTime.home;
  const winner = m.score.winner;
  return {
    id: String(m.id),
    kickoff: m.utcDate,
    competition: LEAGUE_INFO[m.competition.code as League]?.name ?? m.competition.name ?? null,
    home,
    opponent: { id: opponent.id, name: opponent.shortName || opponent.name || "?", crest: opponent.crest },
    goalsFor,
    goalsAgainst,
    // Penaltilar seriyasida hisob teng bo'lishi mumkin — g'olib API'dan.
    result:
      winner === "DRAW"
        ? "D"
        : winner
          ? winner === (home ? "HOME_TEAM" : "AWAY_TEAM")
            ? "W"
            : "L"
          : resultOf(goalsFor, goalsAgainst, null),
  };
}

async function loadFd(id: number, row: Team | undefined): Promise<ProfileData> {
  const now = new Date();
  const [t, list] = await Promise.all([fetchTeam(id), fetchTeamMatches(id, addDays(now, -RECENT_DAYS), now)]);
  return {
    team: {
      id,
      name: t.name ?? row?.name ?? "?",
      shortName: t.shortName || t.name || row?.shortName || "?",
      crest: t.crest ?? row?.crest ?? null,
      country: t.area?.name ?? row?.country ?? null,
      founded: t.founded,
      venue: t.venue,
      colors: t.clubColors,
      website: t.website,
      coach: t.coach?.name ? { name: t.coach.name, nationality: t.coach.nationality } : null,
      competitions: (t.runningCompetitions ?? []).map((c) => LEAGUE_INFO[c.code as League]?.name ?? c.name),
    },
    squad: sortSquad(
      (t.squad ?? []).map((p) => ({
        name: p.name,
        position: positionOf(p.position),
        number: p.shirtNumber ?? null,
        age: ageOf(p.dateOfBirth),
        nationality: p.nationality,
      })),
    ),
    recent: list
      .filter((m) => FINISHED_STATUSES.includes(m.status))
      .sort((a, b) => Date.parse(b.utcDate) - Date.parse(a.utcDate))
      .slice(0, RECENT_LIMIT)
      .map((m) => fdGame(m, id)),
  };
}

// ---- ESPN (Yevropa, Konferensiyalar va AFC ligalari jamoalari) -----------------

const ESPN_COMPETITIONS: Record<string, string> = {
  "UEFA Champions League": LEAGUE_INFO.CL.name,
  "UEFA Europa League": LEAGUE_INFO.EL.name,
  "UEFA Conference League": LEAGUE_INFO.ECL.name,
  "UEFA Europa Conference League": LEAGUE_INFO.ECL.name,
  "AFC Champions League Elite": LEAGUE_INFO.ACL.name,
  "AFC Champions League": LEAGUE_INFO.ACL.name,
  "UEFA Nations League": LEAGUE_INFO.UNL.name,
  "Club Friendly": "O'rtoqlik o'yini",
};

/** "2026-27 Italian Serie A" → "Italian Serie A" (bizdagi turnirlar — o'zbekcha nomi bilan). */
function espnCompetition(e: EspnScheduleEvent) {
  const name = e.season?.displayName?.replace(/^\d{4}(-\d{2})?\s+/, "");
  return name ? (ESPN_COMPETITIONS[name] ?? name) : null;
}

function espnScore(score: EspnScheduleEvent["competitions"][number]["competitors"][number]["score"]) {
  const value = typeof score === "object" ? (score.value ?? score.displayValue) : score;
  const n = Number(value);
  return value === undefined || value === "" || !Number.isFinite(n) ? null : n;
}

async function loadEspn(id: number, row: Team | undefined): Promise<ProfileData> {
  const espnId = String(id - ESPN_ID_OFFSET);
  const [roster, schedule] = await Promise.all([
    fetchEspnRoster(row?.league ?? null, espnId),
    fetchEspnTeamSchedule(espnId),
  ]);
  const recent = schedule
    .filter((e) => e.competitions[0]?.status.type.completed)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, RECENT_LIMIT)
    .flatMap((e): TeamGame[] => {
      const c = e.competitions[0];
      const us = c.competitors.find((x) => x.team.id === espnId);
      const them = c.competitors.find((x) => x.team.id !== espnId);
      if (!us || !them) return [];
      const goalsFor = espnScore(us.score);
      const goalsAgainst = espnScore(them.score);
      const won = us.winner ? true : them.winner ? false : null;
      return [
        {
          id: e.id,
          kickoff: e.date,
          competition: espnCompetition(e),
          home: us.homeAway === "home",
          opponent: {
            id: Number(them.team.id) + ESPN_ID_OFFSET,
            name: them.team.shortDisplayName || them.team.displayName,
            crest: espnLogo(them.team),
          },
          goalsFor,
          goalsAgainst,
          result: resultOf(goalsFor, goalsAgainst, won),
        },
      ];
    });
  const coach = roster.coach?.[0];
  const coachName = [coach?.firstName, coach?.lastName].map((s) => s?.trim()).filter(Boolean).join(" ");
  return {
    team: {
      id,
      name: roster.team?.displayName ?? row?.name ?? "?",
      shortName: roster.team?.shortDisplayName || row?.shortName || roster.team?.displayName || "?",
      crest: (roster.team && espnLogo(roster.team)) ?? row?.crest ?? null,
      country: row?.country ?? null,
      founded: null,
      venue: null,
      colors: null,
      website: null,
      coach: coachName ? { name: coachName, nationality: null } : null,
      competitions: [...new Set(schedule.map(espnCompetition).filter((n): n is string => !!n))].filter(
        (n) => n !== ESPN_COMPETITIONS["Club Friendly"],
      ),
    },
    squad: sortSquad(
      (roster.athletes ?? []).map((a) => ({
        name: a.displayName,
        position: positionOf(a.position?.name),
        number: a.jersey ? Number(a.jersey) || null : null,
        age: a.age ?? null,
        nationality: a.citizenship ?? null,
      })),
    ),
    recent,
  };
}

// ---- Profil ----------------------------------------------------------------------

/** TTL ichida — keshdan; API ishlamasa eskisi qaytadi. */
async function cachedProfile(id: number, row: Team | undefined) {
  const key = `football-team:${id}`;
  const cached = await db.query.csCache.findFirst({ where: eq(csCache.key, key) });
  const old = cached ? { data: cached.data as ProfileData, fetchedAt: cached.fetchedAt } : null;
  if (old && Date.now() - old.fetchedAt.getTime() < PROFILE_TTL_MS) return old;
  const espn = id >= ESPN_ID_OFFSET;
  if (!espn && !process.env.FOOTBALL_DATA_TOKEN) return old;
  try {
    const data = espn ? await loadEspn(id, row) : await loadFd(id, row);
    const fetchedAt = new Date();
    await db
      .insert(csCache)
      .values({ key, data, fetchedAt })
      .onConflictDoUpdate({ target: csCache.key, set: { data, fetchedAt } });
    return { data, fetchedAt };
  } catch (err) {
    console.error(`Jamoa profili (${id}) xatosi:`, err);
    return old;
  }
}

/** Bazadagi kelgusi (va ketayotgan) o'yinlar — o'yinlar ro'yxati bilan bir xil manba. */
async function upcomingGames(id: number): Promise<TeamGame[]> {
  const list = await db
    .select()
    .from(matches)
    .where(
      and(
        gte(matches.kickoff, new Date(Date.now() - 3 * 60 * 60_000)),
        or(eq(matches.homeId, id), eq(matches.awayId, id)),
        notInArray(matches.status, [...FINISHED_STATUSES, ...OFF_STATUSES]),
      ),
    )
    .orderBy(asc(matches.kickoff))
    .limit(UPCOMING_LIMIT);
  const opponentIds = list.map((m) => (m.homeId === id ? m.awayId : m.homeId)).filter((x): x is number => x !== null);
  const crests = await teamCrests(opponentIds);
  return list.map((m) => {
    const home = m.homeId === id;
    const opponentId = home ? m.awayId : m.homeId;
    return {
      id: String(m.id),
      kickoff: m.kickoff.toISOString(),
      competition: LEAGUE_INFO[m.league].name,
      home,
      opponent: {
        id: opponentId,
        name: home ? m.awayName : m.homeName,
        crest: opponentId ? (crests.get(opponentId) ?? null) : null,
      },
      goalsFor: null,
      goalsAgainst: null,
      result: null,
    };
  });
}

async function standingOf(id: number, league: League | null | undefined): Promise<TeamProfile["standing"]> {
  if (!league || !LEAGUES.includes(league)) return null;
  const table = await getStandings(league);
  const r = table?.table.find((x) => x.teamId === id);
  return r ? { league, position: r.position, points: r.points, played: r.played, group: r.group ?? null } : null;
}

/** Jamoa profili: ma'lumotlar, tarkib, so'nggi natijalar, kelgusi o'yinlar va jadvaldagi o'rni. */
export async function teamProfile(id: number): Promise<TeamProfile | null> {
  await ensureSchema();
  const row = await db.query.teams.findFirst({ where: eq(teams.id, id) });
  const profile = await cachedProfile(id, row);
  if (!profile) return null;
  const [standing, upcoming] = await Promise.all([standingOf(id, row?.league), upcomingGames(id)]);
  return { ...profile.data, standing, upcoming, fetchedAt: profile.fetchedAt.toISOString() };
}
