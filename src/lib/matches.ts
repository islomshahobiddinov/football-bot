import { and, asc, eq, gte, inArray, lt, lte, notInArray } from "drizzle-orm";
import {
  db,
  ensureSchema,
  kv,
  LEAGUES,
  matches,
  standings,
  teams,
  type League,
  type Match,
  type StandingRow,
} from "./db";
import { fetchMatches, fetchStandings, type ApiMatch, type ApiTeam } from "./football-api";
import { addDays, DAY_MS, FINISHED_STATUSES, OFF_STATUSES, startOfDay } from "./format";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// To'liq (10 kunlik) yangilanish oralig'i; jonli o'yinlar esa har daqiqada yangilanadi.
const WIDE_SYNC_MS = 30 * MINUTE;
const STANDINGS_TTL_MS = 30 * MINUTE;

async function getKv(key: string) {
  return (await db.query.kv.findFirst({ where: eq(kv.key, key) }))?.value ?? null;
}

async function setKv(key: string, value: string) {
  await db.insert(kv).values({ key, value }).onConflictDoUpdate({ target: kv.key, set: { value } });
}

function teamValues(team: ApiTeam, league: League) {
  if (!team.id || !team.name) return null;
  return {
    id: team.id,
    name: team.name,
    shortName: team.shortName || team.name,
    tla: team.tla,
    crest: team.crest,
    league,
  };
}

/** Jamoani yozadi; Chempionlar ligasi o'yini uning milliy chempionatini almashtirmaydi. */
function upsertTeam(t: NonNullable<ReturnType<typeof teamValues>>) {
  const set = t.league === "CL" ? { ...t, league: undefined } : t;
  return db.insert(teams).values(t).onConflictDoUpdate({ target: teams.id, set });
}

/** API'dan kelgan o'yinlarni bazaga yozadi. */
async function saveMatches(list: ApiMatch[]) {
  if (!list.length) return;
  const known = await db
    .select({ id: matches.id, kickoff: matches.kickoff })
    .from(matches)
    .where(inArray(matches.id, list.map((m) => m.id)));
  const kickoffs = new Map(known.map((m) => [m.id, m.kickoff.getTime()]));

  const teamRows = new Map<number, NonNullable<ReturnType<typeof teamValues>>>();
  const writes = list
    .filter((m) => (LEAGUES as readonly string[]).includes(m.competition.code))
    .map((m) => {
      const league = m.competition.code as League;
      for (const t of [m.homeTeam, m.awayTeam]) {
        const row = teamValues(t, league);
        if (row) teamRows.set(row.id, row);
      }
      const kickoff = new Date(m.utcDate);
      const values = {
        league,
        matchday: m.matchday,
        kickoff,
        status: m.status,
        homeId: m.homeTeam.id,
        awayId: m.awayTeam.id,
        homeName: m.homeTeam.shortName || m.homeTeam.name || "?",
        awayName: m.awayTeam.shortName || m.awayTeam.name || "?",
        homeScore: m.score.fullTime.home,
        awayScore: m.score.fullTime.away,
        updatedAt: new Date(),
      };
      // O'yin vaqti 1 soatdan ko'proq surilgan bo'lsa, xabarlar yangi vaqtga qaytadan yuboriladi.
      const old = kickoffs.get(m.id);
      const moved = old !== undefined && Math.abs(old - kickoff.getTime()) > HOUR;
      const reset = moved ? { soonSent: false, startSent: false, endSent: false, lineupSent: false } : {};
      return db
        .insert(matches)
        .values({ id: m.id, ...values })
        .onConflictDoUpdate({ target: matches.id, set: { ...values, ...reset } });
    });

  const teamWrites = [...teamRows.values()].map(upsertTeam);
  const all = [...writes, ...teamWrites];
  if (all.length) await db.batch(all as [(typeof all)[number], ...typeof all]);
}

/** wide — 2 kun oldin va 7 kun keyin; aks holda faqat kecha–ertaga (jonli o'yinlar uchun). */
export async function syncMatches(wide: boolean) {
  const now = new Date();
  const from = addDays(now, wide ? -2 : -1);
  const to = addDays(now, wide ? 7 : 1);
  await saveMatches(await fetchMatches(LEAGUES, from, to));
  if (wide) await setKv("lastWideSync", String(now.getTime()));
}

/** Hozir ketayotgan yoki boshlanish arafasidagi o'yin bormi (natijani tez-tez yangilash kerak). */
async function hasActiveMatches(now: number) {
  const [row] = await db
    .select({ id: matches.id })
    .from(matches)
    .where(
      and(
        gte(matches.kickoff, new Date(now - 4 * HOUR)),
        lte(matches.kickoff, new Date(now + 2 * MINUTE)),
        notInArray(matches.status, [...FINISHED_STATUSES, ...OFF_STATUSES]),
      ),
    )
    .limit(1);
  return !!row;
}

/** Rejalashtiruvchi har daqiqada chaqiradi: kerak bo'lsa API'dan yangilaydi. */
export async function refreshMatches() {
  if (!process.env.FOOTBALL_DATA_TOKEN) return;
  await ensureSchema();
  const now = Date.now();
  const lastWide = Number((await getKv("lastWideSync")) ?? 0);
  if (now - lastWide > WIDE_SYNC_MS) await syncMatches(true);
  else if (await hasActiveMatches(now)) await syncMatches(false);
}

/** Toshkent vaqti bo'yicha kun (0 — bugun) o'yinlari. */
export async function matchesOfDay(offset: number, leagues: readonly League[]) {
  await ensureSchema();
  if (!leagues.length) return [];
  const from = addDays(startOfDay(), offset);
  return db
    .select()
    .from(matches)
    .where(
      and(
        gte(matches.kickoff, from),
        lt(matches.kickoff, new Date(from.getTime() + DAY_MS)),
        inArray(matches.league, [...leagues]),
      ),
    )
    .orderBy(asc(matches.kickoff), asc(matches.id));
}

export async function liveMatches(leagues: readonly League[]): Promise<Match[]> {
  await ensureSchema();
  if (!leagues.length) return [];
  const now = Date.now();
  const list = await db
    .select()
    .from(matches)
    .where(
      and(
        gte(matches.kickoff, new Date(now - 4 * HOUR)),
        lte(matches.kickoff, new Date(now)),
        inArray(matches.league, [...leagues]),
      ),
    )
    .orderBy(asc(matches.kickoff));
  return list.filter((m) => !FINISHED_STATUSES.includes(m.status) && !OFF_STATUSES.includes(m.status));
}

/** Yaqin kelajakdagi birinchi o'yinlar. */
export async function nextMatches(leagues: readonly League[], limit = 5) {
  await ensureSchema();
  if (!leagues.length) return [];
  return db
    .select()
    .from(matches)
    .where(and(gte(matches.kickoff, new Date()), inArray(matches.league, [...leagues])))
    .orderBy(asc(matches.kickoff))
    .limit(limit);
}

/** So'nggi `hours` soatda tugagan o'yinlar (yangilari birinchi). */
export async function recentResults(leagues: readonly League[], hours = 48) {
  await ensureSchema();
  if (!leagues.length) return [];
  const list = await db
    .select()
    .from(matches)
    .where(
      and(
        gte(matches.kickoff, new Date(Date.now() - hours * HOUR)),
        inArray(matches.status, FINISHED_STATUSES),
        inArray(matches.league, [...leagues]),
      ),
    )
    .orderBy(asc(matches.kickoff));
  return list.reverse();
}

export async function teamCrests(ids: number[]) {
  if (!ids.length) return new Map<number, string | null>();
  const rows = await db
    .select({ id: teams.id, crest: teams.crest })
    .from(teams)
    .where(inArray(teams.id, ids));
  return new Map(rows.map((r) => [r.id, r.crest]));
}

export async function teamsByIds(ids: number[]) {
  if (!ids.length) return [];
  return db.select().from(teams).where(inArray(teams.id, ids));
}

/** Turnir jadvali: 30 daqiqalik kesh, API ishlamasa eskisi qaytadi. */
export async function getStandings(league: League): Promise<{ table: StandingRow[]; fetchedAt: Date } | null> {
  await ensureSchema();
  const cached = await db.query.standings.findFirst({ where: eq(standings.league, league) });
  if (cached && Date.now() - cached.fetchedAt.getTime() < STANDINGS_TTL_MS) return cached;
  if (!process.env.FOOTBALL_DATA_TOKEN) return cached ?? null;

  try {
    const data = await fetchStandings(league);
    if (!data) return cached ?? null;
    const table: StandingRow[] = data.table.map((r) => ({
      position: r.position,
      teamId: r.team.id,
      name: r.team.name ?? "?",
      shortName: r.team.shortName || r.team.name || "?",
      tla: r.team.tla,
      crest: r.team.crest,
      played: r.playedGames,
      won: r.won,
      draw: r.draw,
      lost: r.lost,
      goalsFor: r.goalsFor,
      goalsAgainst: r.goalsAgainst,
      points: r.points,
      form: r.form,
    }));
    const fetchedAt = new Date();
    const teamWrites = data.table
      .map((r) => teamValues(r.team, league))
      .filter((t) => t !== null)
      .map(upsertTeam);
    await db.batch([
      db
        .insert(standings)
        .values({ league, table, fetchedAt })
        .onConflictDoUpdate({ target: standings.league, set: { table, fetchedAt } }),
      ...teamWrites,
    ]);
    return { table, fetchedAt };
  } catch (err) {
    console.error(`Jadval (${league}) xatosi:`, err);
    return cached ?? null;
  }
}
