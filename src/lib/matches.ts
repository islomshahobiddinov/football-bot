import { and, asc, eq, gte, inArray, lt, lte, notInArray } from "drizzle-orm";
import {
  CUPS,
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
import {
  ESPN_ID_OFFSET,
  ESPN_LEAGUES,
  espnLogo,
  espnStatus,
  fetchEspnMatches,
  fetchEspnStandings,
  homeCountries,
  isEspnLeague,
  isNationalLeague,
  neutralHomeCountry,
  type EspnLeague,
  type EspnSoccerEvent,
  type EspnTeam,
} from "./espn-football";
import { fetchCompetitionTeams, fetchMatches, fetchStandings, type ApiMatch, type ApiTeam } from "./football-api";
import { addDays, DAY_MS, FINISHED_STATUSES, LEAGUE_COUNTRY, OFF_STATUSES, startOfDay } from "./format";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// To'liq (10 kunlik) yangilanish oralig'i; jonli o'yinlar esa har daqiqada yangilanadi.
const WIDE_SYNC_MS = 30 * MINUTE;
const STANDINGS_TTL_MS = 30 * MINUTE;
// football-data.org'dagi ligalar (qolganlari — ESPN'dan).
const FD_LEAGUES = LEAGUES.filter((l) => !isEspnLeague(l));

async function getKv(key: string) {
  return (await db.query.kv.findFirst({ where: eq(kv.key, key) }))?.value ?? null;
}

async function setKv(key: string, value: string) {
  await db.insert(kv).values({ key, value }).onConflictDoUpdate({ target: kv.key, set: { value } });
}

type TeamRow = {
  id: number;
  name: string;
  shortName: string;
  tla: string | null;
  crest: string | null;
  league: League;
  country: string | null;
};

function teamValues(team: ApiTeam, league: League, country: string | null = LEAGUE_COUNTRY[league]): TeamRow | null {
  if (!team.id || !team.name) return null;
  return {
    id: team.id,
    name: team.name,
    shortName: team.shortName || team.name,
    tla: team.tla,
    crest: team.crest,
    league,
    country,
  };
}

/**
 * Jamoani yozadi; kubok turniri (Chempionlar ligasi va h.k.) uning milliy chempionatini almashtirmaydi,
 * noma'lum davlat esa ma'lumini o'chirmaydi.
 */
function upsertTeam(t: TeamRow) {
  const set = { ...t, league: CUPS.includes(t.league) ? undefined : t.league, country: t.country ?? undefined };
  return db.insert(teams).values(t).onConflictDoUpdate({ target: teams.id, set });
}

// ---- ESPN (Yevropa, Konferensiyalar va AFC ligalari) ----------------------------

const NAME_NOISE = new Set([
  "fc", "cf", "ac", "afc", "sc", "ssc", "as", "sv", "bv", "fk", "sk", "cd", "ud", "rc", "us",
  "club", "calcio", "the", "de", "da", "do", "del",
]);

/** "Bayer 04 Leverkusen" → "bayer leverkusen" — turli manbalardagi nomlarni solishtirish uchun. */
function normName(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !/^\d+$/.test(w) && !NAME_NOISE.has(w))
    .join(" ");
}

/**
 * ESPN jamoasi → bazadagi football-data.org jamoasi (nomi mos kelsa — sevimlilar, gerb va davlat umumiy),
 * aks holda ESPN id'si (+ ESPN_ID_OFFSET).
 */
async function espnTeamResolver(league: EspnLeague) {
  // Terma jamoalar klublar bilan moslashtirilmaydi.
  if (isNationalLeague(league)) return (t: EspnTeam) => ({ id: Number(t.id) + ESPN_ID_OFFSET, known: false });
  const rows = await db
    .select({ id: teams.id, name: teams.name, shortName: teams.shortName })
    .from(teams)
    .where(lt(teams.id, ESPN_ID_OFFSET));
  const byName = new Map<string, number>();
  for (const r of rows) {
    for (const n of [r.name, r.shortName]) {
      const key = normName(n);
      if (key && !byName.has(key)) byName.set(key, r.id);
    }
  }
  return (t: EspnTeam) => {
    for (const n of [t.displayName, t.shortDisplayName]) {
      const id = n ? byName.get(normName(n)) : undefined;
      if (id) return { id, known: true };
    }
    return { id: Number(t.id) + ESPN_ID_OFFSET, known: false };
  };
}

const nationalCountry = (t: EspnTeam) => t.location || t.displayName;

function espnTeamValues(t: EspnTeam, id: number, league: League, country: string | null): TeamRow {
  return {
    id,
    name: t.displayName,
    shortName: t.shortDisplayName || t.displayName,
    tla: t.abbreviation ?? null,
    crest: espnLogo(t),
    league,
    country,
  };
}

async function teamCountries(ids: number[]) {
  if (!ids.length) return new Map<number, string | null>();
  const rows = await db
    .select({ id: teams.id, country: teams.country })
    .from(teams)
    .where(inArray(teams.id, [...new Set(ids)]));
  return new Map(rows.map((t) => [t.id, t.country]));
}

/** `list` — saqlanadigan o'yinlar, `learn` — jamoalar davlatini aniqlash uchun (oyning barcha o'yinlari). */
async function saveEspnMatches(league: EspnLeague, list: EspnSoccerEvent[], learn: EspnSoccerEvent[]) {
  const resolve = await espnTeamResolver(league);
  const parsed = list.flatMap((e) => {
    const c = e.competitions[0];
    const home = c?.competitors.find((x) => x.homeAway === "home");
    const away = c?.competitors.find((x) => x.homeAway === "away");
    if (!home || !away) return [];
    return [{ e, home, away, homeRef: resolve(home.team), awayRef: resolve(away.team) }];
  });
  if (!parsed.length) return;
  const ids = parsed.map((p) => Number(p.e.id) + ESPN_ID_OFFSET);
  const known = await db.select({ id: matches.id, kickoff: matches.kickoff }).from(matches).where(inArray(matches.id, ids));
  const kickoffs = new Map(known.map((m) => [m.id, m.kickoff.getTime()]));
  const countries = await teamCountries(parsed.flatMap((p) => [p.homeRef.id, p.awayRef.id]));
  const venues = homeCountries(learn);
  // Terma jamoa — o'z davlati; klub — ma'lum istisno, bazadagi davlat, so'ng uy o'yinlari stadioni davlati.
  const countryOf = (t: EspnTeam, id: number) =>
    isNationalLeague(league)
      ? nationalCountry(t)
      : (neutralHomeCountry(t) ?? countries.get(id) ?? venues.get(t.id) ?? null);

  const teamRows = new Map<number, TeamRow>();
  const writes = parsed.map(({ e, home, away, homeRef, awayRef }) => {
    const homeCountry = countryOf(home.team, homeRef.id);
    const awayCountry = countryOf(away.team, awayRef.id);
    if (!homeRef.known) teamRows.set(homeRef.id, espnTeamValues(home.team, homeRef.id, league, homeCountry));
    if (!awayRef.known) teamRows.set(awayRef.id, espnTeamValues(away.team, awayRef.id, league, awayCountry));
    const id = Number(e.id) + ESPN_ID_OFFSET;
    const kickoff = new Date(e.date);
    const started = e.status.type.state !== "pre";
    const score = (s?: string) => (started && s !== undefined && s !== "" ? Number(s) : null);
    const values = {
      league,
      matchday: null,
      kickoff,
      status: espnStatus(e),
      homeId: homeRef.id,
      awayId: awayRef.id,
      homeName: home.team.shortDisplayName || home.team.displayName,
      awayName: away.team.shortDisplayName || away.team.displayName,
      homeCountry,
      awayCountry,
      homeScore: score(home.score),
      awayScore: score(away.score),
      updatedAt: new Date(),
    };
    const old = kickoffs.get(id);
    const moved = old !== undefined && Math.abs(old - kickoff.getTime()) > HOUR;
    const reset = moved ? { soonSent: false, startSent: false, endSent: false, lineupSent: false } : {};
    return db
      .insert(matches)
      .values({ id, ...values })
      .onConflictDoUpdate({ target: matches.id, set: { ...values, ...reset } });
  });
  const all = [...writes, ...[...teamRows.values()].map(upsertTeam)];
  await db.batch(all as [(typeof all)[number], ...typeof all]);
}

async function syncEspn(league: EspnLeague, wide: boolean) {
  const now = new Date();
  const from = addDays(now, wide ? -2 : -1);
  const to = addDays(now, wide ? 7 : 1);
  const all = await fetchEspnMatches(league, from, to);
  const inRange = all.filter((e) => {
    const t = Date.parse(e.date);
    return t >= from.getTime() && t <= to.getTime();
  });
  await saveEspnMatches(league, inRange, all);
}

// Chempionlar ligasi klublari davlati (o'yin javobida yo'q) — kuniga bir marta, 1 ta so'rov.
const TEAM_COUNTRIES_MS = DAY_MS;

async function syncTeamCountries() {
  const last = Number((await getKv("teamCountriesSync")) ?? 0);
  if (Date.now() - last < TEAM_COUNTRIES_MS) return;
  try {
    const writes = (await fetchCompetitionTeams("CL"))
      .map((t) => teamValues(t, "CL", t.area?.name ?? null))
      .filter((t) => t !== null)
      .map(upsertTeam);
    if (writes.length) await db.batch(writes as [(typeof writes)[number], ...typeof writes]);
  } catch (err) {
    console.error("Jamoalar davlati xatosi:", err);
  }
  // Xato bo'lsa ham ertaga qayta uriniladi — so'rovlar limiti tejaladi.
  await setKv("teamCountriesSync", String(Date.now()));
}

/** API'dan kelgan o'yinlarni bazaga yozadi. */
async function saveMatches(list: ApiMatch[]) {
  if (!list.length) return;
  const known = await db
    .select({ id: matches.id, kickoff: matches.kickoff })
    .from(matches)
    .where(inArray(matches.id, list.map((m) => m.id)));
  const kickoffs = new Map(known.map((m) => [m.id, m.kickoff.getTime()]));
  const countries = await teamCountries(
    list.flatMap((m) => [m.homeTeam.id, m.awayTeam.id]).filter((id): id is number => !!id),
  );
  // Bazadagi davlat, bo'lmasa — milliy chempionat davlati.
  const countryOf = (id: number | null, league: League) => (id && countries.get(id)) || LEAGUE_COUNTRY[league];

  const teamRows = new Map<number, TeamRow>();
  const writes = list
    .filter((m) => (FD_LEAGUES as readonly string[]).includes(m.competition.code))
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
        homeCountry: countryOf(m.homeTeam.id, league),
        awayCountry: countryOf(m.awayTeam.id, league),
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

/** football-data.org: wide — 2 kun oldin va 7 kun keyin; aks holda faqat kecha–ertaga (jonli o'yinlar uchun). */
async function syncMatches(wide: boolean) {
  const now = new Date();
  const from = addDays(now, wide ? -2 : -1);
  const to = addDays(now, wide ? 7 : 1);
  await saveMatches(await fetchMatches(FD_LEAGUES, from, to));
}

/** Hozir ketayotgan yoki boshlanish arafasidagi o'yinlari bor ligalar (natijani tez-tez yangilash kerak). */
async function activeLeagues(now: number) {
  const rows = await db
    .selectDistinct({ league: matches.league })
    .from(matches)
    .where(
      and(
        gte(matches.kickoff, new Date(now - 4 * HOUR)),
        lte(matches.kickoff, new Date(now + 2 * MINUTE)),
        notInArray(matches.status, [...FINISHED_STATUSES, ...OFF_STATUSES]),
      ),
    );
  return new Set(rows.map((r) => r.league));
}

/** Rejalashtiruvchi har daqiqada chaqiradi: kerak bo'lsa API'lardan yangilaydi. */
export async function refreshMatches() {
  await ensureSchema();
  const now = Date.now();
  const wide = now - Number((await getKv("lastWideSync")) ?? 0) > WIDE_SYNC_MS;
  const active = wide ? new Set<League>(LEAGUES) : await activeLeagues(now);
  if (!active.size) return;

  // football-data birinchi: ESPN jamoalari bazadagi jamoalar bilan nom bo'yicha moslashtiriladi.
  let fdError: unknown = null;
  if (process.env.FOOTBALL_DATA_TOKEN && FD_LEAGUES.some((l) => active.has(l))) {
    try {
      if (wide) await syncTeamCountries();
      await syncMatches(wide);
    } catch (err) {
      fdError = err;
    }
  }
  // ESPN ligalari football-data xatosiga bog'liq emas.
  for (const league of ESPN_LEAGUES.filter((l) => active.has(l))) {
    try {
      await syncEspn(league, wide);
    } catch (err) {
      console.error(`${league} (ESPN) o'yinlari xatosi:`, err);
    }
  }
  // football-data xatosida keyingi daqiqada qayta uriniladi (lastWideSync yozilmaydi).
  if (fdError) throw fdError;
  if (wide) await setKv("lastWideSync", String(now));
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

type StandingsData = { table: StandingRow[]; teamRows: TeamRow[] };

async function fdStandings(league: League): Promise<StandingsData | null> {
  const data = await fetchStandings(league);
  if (!data) return null;
  return {
    table: data.table.map((r) => ({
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
    })),
    teamRows: data.table.map((r) => teamValues(r.team, league)).filter((t) => t !== null),
  };
}

async function espnStandings(league: EspnLeague): Promise<StandingsData | null> {
  const rows = await fetchEspnStandings(league);
  if (!rows.length) return null;
  const resolve = await espnTeamResolver(league);
  const teamRows: TeamRow[] = [];
  const table = rows
    .sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || a.rank - b.rank)
    .map((r): StandingRow => {
      const ref = resolve(r.team);
      // Davlat noma'lum (null) — o'yinlardan kelgani o'chirilmaydi.
      if (!ref.known) teamRows.push(espnTeamValues(r.team, ref.id, league, isNationalLeague(league) ? nationalCountry(r.team) : null));
      return {
        position: r.rank,
        teamId: ref.id,
        name: r.team.displayName,
        shortName: r.team.shortDisplayName || r.team.displayName,
        tla: r.team.abbreviation ?? null,
        crest: espnLogo(r.team),
        played: r.played,
        won: r.won,
        draw: r.draw,
        lost: r.lost,
        goalsFor: r.goalsFor,
        goalsAgainst: r.goalsAgainst,
        points: r.points,
        form: null,
        group: r.group,
      };
    });
  return { table, teamRows };
}

/** Turnir jadvali: 30 daqiqalik kesh, API ishlamasa eskisi qaytadi. */
export async function getStandings(league: League): Promise<{ table: StandingRow[]; fetchedAt: Date } | null> {
  await ensureSchema();
  const cached = await db.query.standings.findFirst({ where: eq(standings.league, league) });
  if (cached && Date.now() - cached.fetchedAt.getTime() < STANDINGS_TTL_MS) return cached;
  if (!isEspnLeague(league) && !process.env.FOOTBALL_DATA_TOKEN) return cached ?? null;

  try {
    const data = isEspnLeague(league) ? await espnStandings(league) : await fdStandings(league);
    if (!data) return cached ?? null;
    const { table, teamRows } = data;
    const fetchedAt = new Date();
    const teamWrites = teamRows.map(upsertTeam);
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
