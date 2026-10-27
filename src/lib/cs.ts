import { and, asc, desc, eq, gte, inArray, lt, lte, notInArray, or } from "drizzle-orm";
import {
  csEnabled,
  fetchCsMatches,
  fetchCsMatchesByIds,
  fetchCsTeam,
  fetchCsTeamResults,
  fetchCsTournament,
  fetchCsTournaments,
  type PsMatch,
  type PsStanding,
  type PsTeam,
  type PsTournament,
} from "./cs-api";
import { csMapInfo, type MapInfo } from "./cs-maps";
import { csCache, csMatches, csTeams, db, ensureSchema, kv, type CsMatch, type CsTeam } from "./db";
import { addDays, CS_OFF_STATUSES, DAY_MS, isCsTier, startOfDay, type CsTier } from "./format";
import type { CsStandingRow, CsTeamStats } from "./types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// To'liq (10 kunlik) yangilanish oralig'i; jonli o'yinlar esa har daqiqada yangilanadi.
const WIDE_SYNC_MS = 30 * MINUTE;
// CS2 o'yinlari ko'pincha kechikib boshlanadi (oldingi o'yin cho'zilsa): shuncha vaqt kuzatiladi.
const LATE_START_MS = 12 * HOUR;
const TOURNAMENTS_TTL_MS = 30 * MINUTE;
const TOURNAMENT_TTL_MS = 10 * MINUTE;
const TEAM_TTL_MS = 30 * MINUTE;

// ---- PandaScore → baza ----------------------------------------------------------

/** "IEM" + "Cologne 2026" → "IEM Cologne 2026" (seriya nomida liga bo'lsa takrorlanmaydi). */
function eventName(league: PsTournament["league"], serie: PsTournament["serie"]) {
  const full = (serie.full_name || serie.name || "").trim();
  if (!full) return league.name;
  return full.toLowerCase().startsWith(league.name.toLowerCase()) ? full : `${league.name} ${full}`;
}

/** "Grand final: NAVI vs FaZe" → "Grand final". */
function stageOf(name: string) {
  const i = name.indexOf(":");
  return i > 0 ? name.slice(0, i).trim() : null;
}

function streamOf(m: PsMatch) {
  const list = m.streams_list ?? [];
  return (list.find((s) => s.main) ?? list.find((s) => s.official) ?? list[0])?.raw_url ?? null;
}

function teamRow(t: PsTeam): CsTeam {
  return { id: t.id, name: t.name, acronym: t.acronym, logo: t.image_url, location: t.location };
}

function parseMatch(m: PsMatch) {
  const [t1, t2] = m.opponents.map((o) => o.opponent);
  const score = (t?: PsTeam) => (t ? (m.results.find((r) => r.team_id === t.id)?.score ?? null) : null);
  return {
    tier: isCsTier(m.tournament.tier) ? m.tournament.tier : null,
    teams: [t1, t2].filter((t): t is PsTeam => !!t).map(teamRow),
    values: {
      tournamentId: m.tournament.id,
      eventName: eventName(m.league, m.serie),
      tournamentName: m.tournament.name,
      stage: stageOf(m.name),
      bestOf: m.number_of_games || 1,
      kickoff: new Date(m.scheduled_at ?? m.begin_at ?? Date.now()),
      beginAt: m.begin_at ? new Date(m.begin_at) : null,
      endAt: m.end_at ? new Date(m.end_at) : null,
      status: m.status,
      team1Id: t1?.id ?? null,
      team2Id: t2?.id ?? null,
      team1Name: t1?.name ?? "TBD",
      team2Name: t2?.name ?? "TBD",
      team1Location: t1?.location ?? null,
      team2Location: t2?.location ?? null,
      score1: score(t1),
      score2: score(t2),
      winnerId: m.winner_id,
      games: [...m.games]
        .sort((a, b) => a.position - b.position)
        .map((g) => ({ position: g.position, status: g.status, winnerId: g.winner?.id ?? null, map: g.map?.name ?? null })),
      stream: streamOf(m),
    },
  };
}

function upsertTeam(t: CsTeam) {
  return db.insert(csTeams).values(t).onConflictDoUpdate({ target: csTeams.id, set: t });
}

async function saveTeams(list: CsTeam[]) {
  const unique = [...new Map(list.map((t) => [t.id, t])).values()];
  const writes = unique.map(upsertTeam);
  if (writes.length) await db.batch(writes as [(typeof writes)[number], ...typeof writes]);
}

/** Faqat kuzatiladigan darajadagi (S/A/B) turnirlar o'yinlari saqlanadi. */
async function saveMatches(list: PsMatch[]) {
  const parsed = list.map((m) => ({ id: m.id, ...parseMatch(m) })).filter((m) => m.tier !== null);
  if (!parsed.length) return;
  const known = await db
    .select({ id: csMatches.id, kickoff: csMatches.kickoff })
    .from(csMatches)
    .where(inArray(csMatches.id, parsed.map((m) => m.id)));
  const kickoffs = new Map(known.map((m) => [m.id, m.kickoff.getTime()]));

  const writes = parsed.map(({ id, tier, values }) => {
    const set = { ...values, tier: tier!, updatedAt: new Date() };
    // Vaqti 1 soatdan ko'proq surilgan bo'lsa, xabarlar yangi vaqtga qaytadan yuboriladi.
    const old = kickoffs.get(id);
    const moved =
      values.status === "not_started" && old !== undefined && Math.abs(old - values.kickoff.getTime()) > HOUR;
    const reset = moved ? { soonSent: false, startSent: false, endSent: false, mapsSent: 0, mapsStarted: 0 } : {};
    return db
      .insert(csMatches)
      .values({ id, ...set })
      .onConflictDoUpdate({ target: csMatches.id, set: { ...set, ...reset } });
  });
  await db.batch(writes as [(typeof writes)[number], ...typeof writes]);
  await saveTeams(parsed.flatMap((m) => m.teams));
}

async function getKv(key: string) {
  return (await db.query.kv.findFirst({ where: eq(kv.key, key) }))?.value ?? null;
}

async function setKv(key: string, value: string) {
  await db.insert(kv).values({ key, value }).onConflictDoUpdate({ target: kv.key, set: { value } });
}

/** Ketayotgan yoki boshlanishi kutilayotgan o'yinlar (natijani tez-tez yangilash kerak). */
async function activeIds(now: number) {
  const rows = await db
    .select({ id: csMatches.id })
    .from(csMatches)
    .where(
      or(
        eq(csMatches.status, "running"),
        and(
          eq(csMatches.status, "not_started"),
          gte(csMatches.kickoff, new Date(now - LATE_START_MS)),
          lte(csMatches.kickoff, new Date(now + 2 * MINUTE)),
        ),
      ),
    )
    .orderBy(desc(csMatches.kickoff))
    .limit(100);
  return rows.map((r) => r.id);
}

/** Rejalashtiruvchi har daqiqada chaqiradi: kerak bo'lsa API'dan yangilaydi. */
export async function refreshCs() {
  if (!csEnabled()) return;
  await ensureSchema();
  const now = Date.now();
  const lastWide = Number((await getKv("csLastWideSync")) ?? 0);
  if (now - lastWide > WIDE_SYNC_MS) {
    await saveMatches(await fetchCsMatches(addDays(new Date(now), -2), addDays(new Date(now), 7)));
    await setKv("csLastWideSync", String(now));
    return;
  }
  const ids = await activeIds(now);
  if (ids.length) await saveMatches(await fetchCsMatchesByIds(ids));
}

// ---- Bazadan o'qish -------------------------------------------------------------

/** Toshkent vaqti bo'yicha kun (0 — bugun) o'yinlari. */
export async function csMatchesOfDay(offset: number, tiers: readonly CsTier[]) {
  await ensureSchema();
  if (!tiers.length) return [];
  const from = addDays(startOfDay(), offset);
  return db
    .select()
    .from(csMatches)
    .where(
      and(
        gte(csMatches.kickoff, from),
        lt(csMatches.kickoff, new Date(from.getTime() + DAY_MS)),
        inArray(csMatches.tier, [...tiers]),
      ),
    )
    .orderBy(asc(csMatches.kickoff), asc(csMatches.id));
}

export async function csLiveMatches(tiers: readonly CsTier[]) {
  await ensureSchema();
  if (!tiers.length) return [];
  return db
    .select()
    .from(csMatches)
    .where(and(eq(csMatches.status, "running"), inArray(csMatches.tier, [...tiers])))
    .orderBy(asc(csMatches.kickoff));
}

export async function csNextMatches(tiers: readonly CsTier[], limit = 5) {
  await ensureSchema();
  if (!tiers.length) return [];
  return db
    .select()
    .from(csMatches)
    .where(
      and(
        eq(csMatches.status, "not_started"),
        gte(csMatches.kickoff, new Date()),
        inArray(csMatches.tier, [...tiers]),
      ),
    )
    .orderBy(asc(csMatches.kickoff))
    .limit(limit);
}

/** So'nggi `hours` soatda tugagan o'yinlar (yangilari birinchi). */
export async function csRecentResults(tiers: readonly CsTier[], hours = 48) {
  await ensureSchema();
  if (!tiers.length) return [];
  return db
    .select()
    .from(csMatches)
    .where(
      and(
        gte(csMatches.kickoff, new Date(Date.now() - hours * HOUR)),
        eq(csMatches.status, "finished"),
        inArray(csMatches.tier, [...tiers]),
      ),
    )
    .orderBy(desc(csMatches.kickoff));
}

export async function csMatchById(id: number) {
  await ensureSchema();
  return (await db.query.csMatches.findFirst({ where: eq(csMatches.id, id) })) ?? null;
}

export async function csTeamsByIds(ids: number[]) {
  if (!ids.length) return [];
  await ensureSchema();
  return db.select().from(csTeams).where(inArray(csTeams.id, ids));
}

// ---- Mini App uchun ko'rinish ---------------------------------------------------

type MatchFields = Omit<CsMatch, "soonSent" | "startSent" | "endSent" | "mapsSent" | "mapsStarted" | "updatedAt" | "tier"> & { tier: CsTier | null };

// Sanalar Date ko'rinishida qaytadi — javobda (JSON) satrga aylanadi, lib/types.ts'dagi turlarga mos.
function matchDto(m: MatchFields, teams: Map<number, CsTeam>) {
  const ref = (id: number | null, name: string) => {
    const t = id !== null ? teams.get(id) : undefined;
    return { id, name, acronym: t?.acronym ?? null, logo: t?.logo ?? null, location: t?.location ?? null };
  };
  return {
    id: m.id,
    tournamentId: m.tournamentId,
    event: m.eventName,
    tournament: m.tournamentName,
    tier: m.tier,
    stage: m.stage,
    bestOf: m.bestOf,
    kickoff: m.kickoff,
    status: m.status,
    team1: ref(m.team1Id, m.team1Name),
    team2: ref(m.team2Id, m.team2Name),
    score1: m.score1,
    score2: m.score2,
    winnerId: m.winnerId,
    games: m.games,
    stream: m.stream,
  };
}

/** Bazadagi o'yinlar — jamoa logolari bilan. */
export async function csMatchDtos(list: CsMatch[]) {
  const ids = list.flatMap((m) => [m.team1Id, m.team2Id]).filter((id): id is number => id !== null);
  const teams = new Map((await csTeamsByIds([...new Set(ids)])).map((t) => [t.id, t]));
  return list.map((m) => matchDto(m, teams));
}

/** API'dan to'g'ridan-to'g'ri kelgan o'yin (turnir yoki jamoa sahifasi uchun). */
function psMatchDto(m: PsMatch) {
  const { tier, teams, values } = parseMatch(m);
  return matchDto({ id: m.id, tier, ...values }, new Map(teams.map((t) => [t.id, t])));
}

/** O'yin sahifasi uchun: bazada bo'lmasa (eski yoki boshqa darajadagi o'yin) — API'dan. */
export async function csMatchView(id: number) {
  let fields: MatchFields;
  let dto: ReturnType<typeof matchDto>;
  const row = await csMatchById(id);
  if (row) {
    fields = row;
    dto = (await csMatchDtos([row]))[0];
  } else {
    if (!csEnabled()) return null;
    const [m] = await fetchCsMatchesByIds([id]);
    if (!m) return null;
    const { tier, values } = parseMatch(m);
    fields = { id: m.id, tier, ...values };
    dto = psMatchDto(m);
  }
  // Xarita nomlari va raundlar hisobi (bo3.gg) — o'yin boshlangan bo'lsa.
  const info = fields.status === "not_started" ? new Map<number, MapInfo>() : await csMapInfo(fields);
  return {
    ...dto,
    games: dto.games.map((g) => ({
      ...g,
      map: info.get(g.position)?.map ?? g.map,
      rounds: info.get(g.position)?.rounds ?? null,
    })),
  };
}

const CURRENCIES: Record<string, string> = { "United States Dollar": "$", Euro: "€" };

/** "1000000 United States Dollar" → "$1 000 000". */
function prizepool(value: string | null) {
  const match = value?.match(/^(\d+)\s+(.+)$/);
  if (!match) return value;
  const amount = match[1].replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const sign = CURRENCIES[match[2]];
  return sign ? `${sign}${amount}` : `${amount} ${match[2]}`;
}

function tournamentDto(t: PsTournament) {
  return {
    id: t.id,
    name: t.name,
    event: eventName(t.league, t.serie),
    tier: isCsTier(t.tier) ? t.tier : null,
    beginAt: t.begin_at,
    endAt: t.end_at,
    prizepool: prizepool(t.prizepool),
    region: t.region ?? null,
    winnerId: t.winner_id,
    logo: t.league.image_url,
  };
}

function standingDto(s: PsStanding): CsStandingRow {
  return {
    rank: s.rank,
    team: {
      id: s.team.id,
      name: s.team.name,
      acronym: s.team.acronym,
      logo: s.team.image_url,
      location: s.team.location ?? null,
    },
    wins: s.wins ?? null,
    losses: s.losses ?? null,
    mapWins: s.game_wins ?? null,
    mapLosses: s.game_losses ?? null,
  };
}

// ---- Kesh (turnirlar, jadval, statistika) ---------------------------------------

/** TTL ichida — keshdan; API ishlamasa eskisi qaytadi. TTL keshdagi ma'lumotga qarab ham bo'lishi mumkin. */
async function cached<T>(
  key: string,
  ttl: number | ((data: T) => number),
  load: () => Promise<T>,
): Promise<{ data: T; fetchedAt: Date } | null> {
  await ensureSchema();
  const row = await db.query.csCache.findFirst({ where: eq(csCache.key, key) });
  const old = row ? { data: row.data as T, fetchedAt: row.fetchedAt } : null;
  if (old && Date.now() - old.fetchedAt.getTime() < (typeof ttl === "function" ? ttl(old.data) : ttl)) return old;
  if (!csEnabled()) return old;
  try {
    const data = await load();
    const fetchedAt = new Date();
    await db
      .insert(csCache)
      .values({ key, data, fetchedAt })
      .onConflictDoUpdate({ target: csCache.key, set: { data, fetchedAt } });
    return { data, fetchedAt };
  } catch (err) {
    console.error(`CS2 (${key}) xatosi:`, err);
    return old;
  }
}

/** Davom etayotgan, kelgusi va yaqinda tugagan turnirlar (S/A/B-tier). */
export async function csTournaments() {
  return cached("tournaments", TOURNAMENTS_TTL_MS, async () => {
    const { running, upcoming, past } = await fetchCsTournaments();
    const keep = (t: PsTournament) => isCsTier(t.tier);
    return {
      running: running.filter(keep).map(tournamentDto),
      upcoming: upcoming.filter(keep).slice(0, 40).map(tournamentDto),
      past: past.filter(keep).slice(0, 30).map(tournamentDto),
    };
  });
}

/** Turnir: ma'lumot, jadval (guruh yoki pley-off) va barcha o'yinlari. */
export async function csTournament(id: number) {
  // Jonli o'yin bo'lsa — har daqiqada yangilanadi (hisob va jadval o'zgarib turadi).
  const ttl = (d: { matches: { status: string }[] }) =>
    d.matches.some((m) => m.status === "running") ? MINUTE : TOURNAMENT_TTL_MS;
  const result = await cached(`tournament:${id}`, ttl, async () => {
    const { tournament, standings, matches } = await fetchCsTournament(id);
    await saveTeams([
      ...standings.map((s) => teamRow(s.team)),
      ...matches.flatMap((m) => m.opponents.map((o) => teamRow(o.opponent))),
    ]);
    return {
      tournament: tournamentDto(tournament),
      standings: standings.map(standingDto).sort((a, b) => a.rank - b.rank),
      matches: matches.map(psMatchDto),
    };
  });
  return result ? { ...result.data, fetchedAt: result.fetchedAt } : null;
}

/** Jamoa statistikasi so'nggi 30 ta o'yini bo'yicha. */
export async function csTeamStats(teamId: number) {
  const result = await cached(`team:${teamId}`, TEAM_TTL_MS, async () => {
    const results = await fetchCsTeamResults(teamId, 30);
    const opponents = results.flatMap((m) => m.opponents.map((o) => o.opponent));
    const team = opponents.find((t) => t.id === teamId) ?? (await fetchCsTeam(teamId));
    await saveTeams([teamRow(team), ...opponents.map(teamRow)]);

    const done = results.filter((m) => m.status === "finished" && m.winner_id !== null);
    const won = (m: PsMatch) => m.winner_id === teamId;
    let mapsWon = 0;
    let mapsLost = 0;
    const maps = new Map<string, { name: string; played: number; won: number }>();
    for (const m of done) {
      for (const r of m.results) {
        if (r.team_id === teamId) mapsWon += r.score;
        else mapsLost += r.score;
      }
      for (const g of m.games) {
        const name = g.map?.name;
        if (!name || g.status !== "finished" || !g.winner?.id) continue;
        const entry = maps.get(name) ?? { name, played: 0, won: 0 };
        entry.played++;
        if (g.winner.id === teamId) entry.won++;
        maps.set(name, entry);
      }
    }
    let streak: CsTeamStats["streak"] = null;
    if (done.length) {
      const win = won(done[0]);
      let count = 0;
      while (count < done.length && won(done[count]) === win) count++;
      streak = { win, count };
    }
    const wins = done.filter(won).length;
    return {
      team: { id: team.id, name: team.name, acronym: team.acronym, logo: team.image_url, location: team.location },
      played: done.length,
      wins,
      losses: done.length - wins,
      mapsWon,
      mapsLost,
      form: done.slice(0, 5).map((m): "W" | "L" => (won(m) ? "W" : "L")),
      streak,
      maps: [...maps.values()].sort((a, b) => b.played - a.played),
      recent: done.slice(0, 10).map(psMatchDto),
    };
  });
  if (!result) return null;

  // Kelgusi o'yinlar — bazadan (har daqiqada yangilanadi).
  const upcoming = await db
    .select()
    .from(csMatches)
    .where(
      and(
        or(eq(csMatches.team1Id, teamId), eq(csMatches.team2Id, teamId)),
        gte(csMatches.kickoff, new Date(Date.now() - LATE_START_MS)),
        notInArray(csMatches.status, ["finished", ...CS_OFF_STATUSES]),
      ),
    )
    .orderBy(asc(csMatches.kickoff))
    .limit(5);
  return { ...result.data, upcoming: await csMatchDtos(upcoming), fetchedAt: result.fetchedAt };
}
