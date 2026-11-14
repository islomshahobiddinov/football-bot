import type { League } from "./db";

// ESPN'ning ochiq (norasmiy) API'si, kalitsiz: football-data.org bepul tarifida yo'q turnirlar.
const BASE = "https://site.api.espn.com/apis";

const SLUGS = {
  EL: "uefa.europa",
  ECL: "uefa.europa.conf",
  ACL: "afc.champions",
  UNL: "uefa.nations",
} as const satisfies Partial<Record<League, string>>;

export type EspnLeague = keyof typeof SLUGS;
export const ESPN_LEAGUES = Object.keys(SLUGS) as EspnLeague[];
export const isEspnLeague = (league: string): league is EspnLeague => league in SLUGS;
/** Terma jamoalar turnirlari: jamoa — davlatning o'zi (klublar bilan nomi bo'yicha moslashtirilmaydi). */
export const isNationalLeague = (league: string) => league === "UNL";

/** ESPN o'yin va jamoa id'lari football-data.org id'lari bilan to'qnashmasligi uchun qo'shiladi. */
export const ESPN_ID_OFFSET = 1_000_000_000;

export type EspnTeam = {
  id: string;
  displayName: string;
  shortDisplayName?: string;
  abbreviation?: string;
  /** Terma jamoalarda — davlat nomi ("Italy"). */
  location?: string;
  logo?: string;
  logos?: { href: string }[];
};

export type EspnSoccerEvent = {
  id: string;
  date: string;
  status: { type: { name: string; state: "pre" | "in" | "post" } };
  competitions: {
    venue?: { address?: { country?: string } };
    competitors: { homeAway: "home" | "away"; score?: string; team: EspnTeam }[];
  }[];
};

type StandingEntry = { team: EspnTeam; stats: { name: string; value?: number }[] };

type StandingsResponse = {
  children?: { name: string; standings?: { entries?: StandingEntry[] } }[];
};

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`ESPN ${res.status}: ${path}`);
  const data = (await res.json()) as T & { code?: number; message?: string };
  if (data.code) throw new Error(`ESPN ${data.code}: ${data.message ?? path}`);
  return data;
}

/** "202610" — ESPN futbolda kunlar oralig'ini bermaydi, faqat bitta kun yoki butun oy. */
const month = (t: number) => new Date(t).toISOString().slice(0, 7).replace("-", "");

/**
 * Oraliq tushadigan oylarning barcha o'yinlari (chetlarida bir kun zaxira bilan) — oraliq bo'yicha
 * saralash chaqiruvchida: oyning qolgan o'yinlari jamoalar davlatini aniqlashga ishlatiladi.
 */
export async function fetchEspnMatches(league: EspnLeague, from: Date, to: Date): Promise<EspnSoccerEvent[]> {
  const day = 86_400_000;
  const months = new Set<string>();
  for (let t = from.getTime() - day; t <= to.getTime() + day; t += day) months.add(month(t));
  const lists = await Promise.all(
    [...months].map((m) =>
      get<{ events?: EspnSoccerEvent[] }>(`/site/v2/sports/soccer/${SLUGS[league]}/scoreboard?dates=${m}`),
    ),
  );
  const seen = new Set<string>();
  return lists.flatMap((l) => l.events ?? []).filter((e) => !seen.has(e.id) && !!seen.add(e.id));
}

// Uy o'yinlarini boshqa davlatda o'tkazadigan klublar (stadion davlati ularga mos emas).
const NEUTRAL_HOME: Record<string, string> = {
  tractor: "Iran",
  "esteghlal fc": "Iran",
  esteghlal: "Iran",
  persepolis: "Iran",
  "sepahan sc": "Iran",
  sepahan: "Iran",
  "foolad fc": "Iran",
};

/** Uy o'yinlarini boshqa davlatda o'tkazadigan klub davlati (bo'lmasa — null). */
export const neutralHomeCountry = (t: EspnTeam) => NEUTRAL_HOME[t.displayName.trim().toLowerCase()] ?? null;

/**
 * ESPN jamoa davlatini bermaydi: jamoa uy o'yinlari stadioni davlatidan aniqlanadi
 * (ESPN team id → davlat nomi).
 */
export function homeCountries(events: EspnSoccerEvent[]): Map<string, string> {
  const result = new Map<string, string>();
  for (const e of events) {
    const c = e.competitions[0];
    const home = c?.competitors.find((x) => x.homeAway === "home")?.team;
    const country = c?.venue?.address?.country;
    if (home && country && !result.has(home.id)) result.set(home.id, country);
  }
  return result;
}

const GROUP_NAMES: Record<string, string> = {
  "East Region": "Sharq zonasi",
  "West Region": "Gʻarb zonasi",
};

/** "Group A1" → "A1 guruhi" (Millatlar ligasi). */
const groupName = (name: string) => GROUP_NAMES[name] ?? name.replace(/^Group (S+)$/, "$1 guruhi");

/** Turnir jadvali; bir nechta guruh bo'lsa (AFC: Sharq / G'arb, Millatlar ligasi: A1…D2) — har biri o'z nomi bilan. */
export async function fetchEspnStandings(league: EspnLeague) {
  const data = await get<StandingsResponse>(`/v2/sports/soccer/${SLUGS[league]}/standings`);
  const groups = data.children ?? [];
  return groups.flatMap((g) =>
    (g.standings?.entries ?? []).map((e) => {
      const stat = (name: string) => e.stats.find((s) => s.name === name)?.value ?? 0;
      return {
        group: groups.length > 1 ? groupName(g.name) : null,
        team: e.team,
        rank: stat("rank"),
        played: stat("gamesPlayed"),
        won: stat("wins"),
        draw: stat("ties"),
        lost: stat("losses"),
        goalsFor: stat("pointsFor"),
        goalsAgainst: stat("pointsAgainst"),
        points: stat("points"),
      };
    }),
  );
}

export type EspnRoster = {
  team?: EspnTeam;
  athletes?: {
    displayName: string;
    jersey?: string;
    age?: number;
    /** Fuqaroligi: "England". */
    citizenship?: string;
    position?: { name?: string };
  }[];
  coach?: { firstName?: string; lastName?: string }[];
};

/**
 * Jamoa tarkibi va murabbiyi. ESPN tarkibni faqat jamoa qatnashayotgan turnir manzilida beradi:
 * avval `league`, so'ng qolgan ESPN turnirlari sinab ko'riladi.
 */
export async function fetchEspnRoster(league: string | null, espnId: string) {
  const first = league && isEspnLeague(league) ? [league] : [];
  let error: unknown = null;
  for (const l of new Set([...first, ...ESPN_LEAGUES])) {
    try {
      return await get<EspnRoster>(`/site/v2/sports/soccer/${SLUGS[l]}/teams/${espnId}/roster`);
    } catch (err) {
      error = err;
    }
  }
  throw error;
}

export type EspnScheduleEvent = {
  id: string;
  date: string;
  /** "2026-27 Italian Serie A", "2026 Club Friendly". */
  season?: { displayName?: string };
  competitions: {
    status: { type: { completed: boolean } };
    competitors: {
      homeAway: "home" | "away";
      winner?: boolean;
      // Jadval javobida hisob obyekt ko'rinishida keladi.
      score?: string | { value?: number; displayValue?: string };
      team: EspnTeam;
    }[];
  }[];
};

/** Jamoaning joriy mavsumdagi o'tgan o'yinlari — barcha turnirlarda (chempionat, kuboklar, o'rtoqlik). */
export async function fetchEspnTeamSchedule(espnId: string) {
  const data = await get<{ events?: EspnScheduleEvent[] }>(`/site/v2/sports/soccer/all/teams/${espnId}/schedule`);
  return data.events ?? [];
}

/** ESPN statusi → football-data.org statusi (xabarlar va ko'rinishlar shu nomlar bilan ishlaydi). */
export function espnStatus(e: EspnSoccerEvent): string {
  const { name, state } = e.status.type;
  switch (name) {
    case "STATUS_HALFTIME":
      return "PAUSED";
    case "STATUS_EXTRA_TIME":
    case "STATUS_OVERTIME":
    case "STATUS_END_OF_REGULATION":
      return "EXTRA_TIME";
    case "STATUS_SHOOTOUT":
      return "PENALTY_SHOOTOUT";
    case "STATUS_POSTPONED":
      return "POSTPONED";
    case "STATUS_CANCELED":
    case "STATUS_CANCELLED":
      return "CANCELLED";
    case "STATUS_SUSPENDED":
    case "STATUS_ABANDONED":
      return "SUSPENDED";
  }
  return state === "in" ? "IN_PLAY" : state === "post" ? "FINISHED" : "TIMED";
}

export const espnLogo = (t: EspnTeam) => t.logo ?? t.logos?.[0]?.href ?? null;
