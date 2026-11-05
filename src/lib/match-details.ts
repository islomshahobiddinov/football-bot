import { eq } from "drizzle-orm";
import {
  apiFootballEnabled,
  eventMinute,
  fetchMatchDetails,
  goalTimeline,
  STAT_ROWS,
  type MatchDetails,
} from "./api-football";
import { csCache, db, ensureSchema, matches, type Match } from "./db";
import { DAY_MS, isFinished } from "./format";
import { teamsByIds } from "./matches";
import type { MatchDetailsView, MatchEvent, MatchStatRow, MatchView } from "./types";

const MINUTE = 60_000;
// Statistika to'liq bo'lmasa (API kechiksa yoki o'yin topilmasa) qayta urinish oralig'i.
const RETRY_MS = 30 * MINUTE;
// Bundan eski o'yinlar uchun qayta urinilmaydi (API-Football kunlik limiti 100 ta so'rov).
const RETRY_UNTIL_MS = 2 * DAY_MS;

// Bazada saqlanadigan ko'rinish (Map JSON'ga yozilmaydi).
type StoredDetails = Omit<MatchDetails, "stats"> & { stats: [string, [unknown, unknown]][] };
type CacheEntry = { details: StoredDetails | null; complete: boolean };

const cacheKey = (id: number) => `football-match:${id}`;

const toStored = (d: MatchDetails): StoredDetails => ({ ...d, stats: [...d.stats] as StoredDetails["stats"] });

const fromStored = (d: StoredDetails): MatchDetails => ({
  ...d,
  stats: new Map(d.stats) as MatchDetails["stats"],
});

/** Statistika va baholar kelgan bo'lsa — tafsilotlar to'liq, ular boshqa o'zgarmaydi. */
const isComplete = (d: MatchDetails | null) => !!d && d.stats.size > 0;

async function writeCache(id: number, entry: CacheEntry) {
  const fetchedAt = new Date();
  await db
    .insert(csCache)
    .values({ key: cacheKey(id), data: entry, fetchedAt })
    .onConflictDoUpdate({ target: csCache.key, set: { data: entry, fetchedAt } });
}

/** Bot "O'yin tugadi" xabari uchun olgan tafsilotlarni saqlaydi — mini app'da qayta so'rov ketmaydi. */
export async function saveMatchDetails(id: number, d: MatchDetails) {
  try {
    await writeCache(id, { details: toStored(d), complete: isComplete(d) });
  } catch (err) {
    console.warn(`O'yin tafsilotlari (${id}) saqlanmadi:`, err);
  }
}

// Bir vaqtda ochilgan sahifalar API'ga bitta so'rov yuboradi.
const inflight = ((globalThis as unknown as { matchDetailsInflight?: Map<number, Promise<MatchDetails | null>> })
  .matchDetailsInflight ??= new Map());

async function cachedDetails(m: Match, names: { home: string; away: string }): Promise<MatchDetails | null> {
  const row = await db.query.csCache.findFirst({ where: eq(csCache.key, cacheKey(m.id)) });
  const entry = row?.data as CacheEntry | undefined;
  const old = entry?.details ? fromStored(entry.details) : null;
  if (entry?.complete) return old;
  if (!apiFootballEnabled()) return old;
  const now = Date.now();
  if (row && now - row.fetchedAt.getTime() < RETRY_MS) return old;
  if (row && now - m.kickoff.getTime() > RETRY_UNTIL_MS) return old;

  let pending = inflight.get(m.id);
  if (!pending) {
    pending = (async () => {
      const fresh = await fetchMatchDetails(m, names);
      const details = fresh ?? old;
      await writeCache(m.id, { details: details && toStored(details), complete: isComplete(details) });
      return details;
    })().finally(() => inflight.delete(m.id));
    inflight.set(m.id, pending);
  }
  return pending;
}

function cardKind(detail: string): MatchEvent["kind"] {
  return detail === "Yellow Card" ? "yellow" : "red";
}

function detailsView(d: MatchDetails): MatchDetailsView {
  const at = (minute: string) => {
    const [base, extra] = minute.replace("'", "").split("+").map(Number);
    return base * 100 + (extra || 0);
  };

  const goals: MatchEvent[] = goalTimeline(d).map(({ event: e, forHome, score }) => ({
    minute: eventMinute(e),
    home: forHome,
    kind: e.detail === "Own Goal" ? "own-goal" : e.detail === "Penalty" ? "penalty" : "goal",
    player: e.player.name ?? "?",
    assist: e.detail === "Normal Goal" ? e.assist.name : null,
    score,
  }));
  const others: MatchEvent[] = d.events
    .filter(
      (e) =>
        e.comments !== "Penalty Shootout" &&
        ((e.type === "Goal" && e.detail === "Missed Penalty") || e.type === "Card"),
    )
    .map((e) => ({
      minute: eventMinute(e),
      home: e.team.id === d.homeId,
      kind: e.type === "Card" ? cardKind(e.detail) : "missed-penalty",
      player: e.player.name ?? "?",
      assist: null,
      score: null,
    }));
  const events = [...goals, ...others].sort((a, b) => at(a.minute) - at(b.minute));

  const stats: MatchStatRow[] = [];
  for (const [type, label] of STAT_ROWS) {
    const values = d.stats.get(type);
    if (!values || values.every((v) => v === null)) continue;
    const [home, away] = values.map((v) => String(v ?? 0));
    const [h, a] = [home, away].map((v) => Math.max(0, parseFloat(v) || 0));
    stats.push({ label, home, away, homeShare: h + a ? h / (h + a) : 0.5 });
  }

  const hasHalf = d.halfTime.home !== null && d.halfTime.away !== null;
  return {
    halfTime: hasHalf ? d.halfTime : null,
    penalties: d.penalties,
    events,
    stats,
    ratings: d.ratings,
    best: d.best,
  };
}

/** Bitta futbol o'yini; tugagan bo'lsa — statistika bilan. */
export async function footballMatchView(id: number): Promise<MatchView | null> {
  await ensureSchema();
  const m = await db.query.matches.findFirst({ where: eq(matches.id, id) });
  if (!m) return null;
  const rows = await teamsByIds([m.homeId, m.awayId].filter((x): x is number => x !== null));
  const team = (teamId: number | null) => rows.find((t) => t.id === teamId);
  const names = {
    home: team(m.homeId)?.name ?? m.homeName,
    away: team(m.awayId)?.name ?? m.awayName,
  };
  const details = isFinished(m.status) ? await cachedDetails(m, names) : null;
  return {
    id: m.id,
    league: m.league,
    matchday: m.matchday,
    kickoff: m.kickoff.toISOString(),
    status: m.status,
    home: { id: m.homeId, name: m.homeName, crest: team(m.homeId)?.crest ?? null, country: m.homeCountry },
    away: { id: m.awayId, name: m.awayName, crest: team(m.awayId)?.crest ?? null, country: m.awayCountry },
    homeScore: m.homeScore,
    awayScore: m.awayScore,
    details: details && detailsView(details),
    detailsEnabled: apiFootballEnabled(),
  };
}
