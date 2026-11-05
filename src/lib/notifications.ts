import { and, eq, gte, inArray, lte, or } from "drizzle-orm";
import { apiFootballEnabled, fetchLineups, fetchMatchDetails, type MatchDetails } from "./api-football";
import { appButton, sendNotification, type InlineKeyboard } from "./bot";
import { db, ensureSchema, matches, teams, users, type Match, type User } from "./db";
import { isFinished, isLive, isUpcoming, OFF_STATUSES } from "./format";
import {
  lineupText,
  matchEndText,
  notificationText,
  ratingsText,
  type NotifyKind,
  type TeamLabels,
} from "./messages";
import { saveMatchDetails } from "./match-details";
import { ownerTelegramId } from "./users";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// API status kechiksa ham "boshlandi" xabari jadval bo'yicha shuncha vaqtdan keyin ketadi.
const START_FALLBACK_MS = 3 * MINUTE;
// Eskirgan xabarlar ketmasligi uchun (masalan server o'chiq bo'lgan bo'lsa).
const START_LATE_MS = 45 * MINUTE;
const END_LATE_MS = 3.5 * HOUR;

const FLAG = {
  soon: matches.soonSent,
  start: matches.startSent,
  end: matches.endSent,
  lineup: matches.lineupSent,
} as const;
const FIELD = { soon: "soonSent", start: "startSent", end: "endSent", lineup: "lineupSent" } as const;

/** Bir vaqtda bir necha jarayon ishlasa ham har bir xabar bir marta ketishi uchun. */
async function claim(m: Match, kind: keyof typeof FIELD) {
  const [row] = await db
    .update(matches)
    .set({ [FIELD[kind]]: true })
    .where(and(eq(matches.id, m.id), eq(FLAG[kind], false)))
    .returning({ id: matches.id });
  return !!row;
}

/** Shu o'yin uchun hozir qaysi xabar(lar) kerak; `send: false` — faqat belgilanadi. */
function dueEvents(m: Match, now: number): { kind: NotifyKind; send: boolean }[] {
  const kickoff = m.kickoff.getTime();
  const events: { kind: NotifyKind; send: boolean }[] = [];
  const off = OFF_STATUSES.includes(m.status);

  if (!m.soonSent) {
    if (isUpcoming(m.status) && kickoff - now <= HOUR) {
      events.push({ kind: "soon", send: kickoff > now });
    } else if (!isUpcoming(m.status)) {
      events.push({ kind: "soon", send: false });
    }
  }
  if (!m.startSent) {
    const started = isLive(m.status) || (isUpcoming(m.status) && now >= kickoff + START_FALLBACK_MS);
    if (started) events.push({ kind: "start", send: now < kickoff + START_LATE_MS });
    else if (isFinished(m.status) || (off && now >= kickoff)) events.push({ kind: "start", send: false });
  }
  if (!m.endSent) {
    if (isFinished(m.status)) events.push({ kind: "end", send: now < kickoff + END_LATE_MS });
    else if (off && now >= kickoff) events.push({ kind: "end", send: false });
  }
  return events;
}

function wants(user: User, kind: NotifyKind, m: Match) {
  const enabled = kind === "soon" ? user.notifySoon : kind === "start" ? user.notifyStart : user.notifyEnd;
  if (!enabled || !user.leagues.includes(m.league)) return false;
  if (!user.onlyFavorites) return true;
  return [m.homeId, m.awayId].some((id) => id !== null && user.favorites.includes(id));
}

/** Rejalashtiruvchi har daqiqada chaqiradi. Yuborilgan xabarlar sonini qaytaradi. */
export async function runNotifications(): Promise<number> {
  await ensureSchema();
  const now = Date.now();
  const candidates = await db
    .select()
    .from(matches)
    .where(
      and(
        gte(matches.kickoff, new Date(now - 6 * HOUR)),
        lte(matches.kickoff, new Date(now + HOUR)),
        or(eq(matches.soonSent, false), eq(matches.startSent, false), eq(matches.endSent, false)),
      ),
    );

  const toSend: Record<NotifyKind, Match[]> = { soon: [], start: [], end: [] };
  for (const m of candidates) {
    for (const event of dueEvents(m, now)) {
      if ((await claim(m, event.kind)) && event.send) toSend[event.kind].push(m);
    }
  }

  // Xabarlar faqat bot egasiga (OWNER_TELEGRAM_ID) ketadi.
  const owner = ownerTelegramId();
  const list = await db
    .select()
    .from(users)
    .where(and(eq(users.blocked, false), owner ? eq(users.telegramId, owner) : undefined));
  const lineups = apiFootballEnabled() ? await dueLineups(now, list) : [];
  if (!toSend.soon.length && !toSend.start.length && !toSend.end.length && !lineups.length) return 0;

  const app = appButton("📱 Barcha o'yinlar");
  const keyboard: InlineKeyboard | undefined = app ? [[app]] : undefined;
  const details = endDetails();
  let sent = 0;
  for (const user of list) {
    const texts: string[] = [];
    for (const kind of ["end", "start", "soon"] as const) {
      const games = toSend[kind].filter((m) => wants(user, kind, m));
      if (!games.length) continue;
      // API-Football ulangan bo'lsa, har bir tugagan o'yin statistikasi bilan alohida xabarda.
      if (kind === "end" && apiFootballEnabled()) {
        for (const m of games) {
          const { data, labels } = await details(m);
          texts.push(matchEndText(m, data, user, labels));
          // O'yinchilar baholari — alohida xabarda, natijadan keyin.
          const ratings = ratingsText(m, data, user);
          if (ratings) texts.push(ratings);
        }
      } else {
        texts.push(notificationText(kind, games, user));
      }
    }
    for (const { m, data } of lineups) {
      if (wants(user, "soon", m)) texts.push(lineupText(m, data, user));
    }

    for (const text of texts) {
      const result = await sendNotification(user.telegramId, text, keyboard);
      if (result === "ok") sent++;
      if (result === "blocked") {
        await db.update(users).set({ blocked: true }).where(eq(users.id, user.id));
        break;
      }
      // Telegram cheklovi: sekundiga ~30 xabar.
      await new Promise((r) => setTimeout(r, 40));
    }
  }
  return sent;
}

// Tarkiblar odatda o'yindan 20–60 daqiqa oldin e'lon qilinadi: shu oraliqda vaqti-vaqti bilan
// tekshiriladi (API-Football bepul tarifi kuniga 100 ta so'rov).
const LINEUP_FROM_MS = 55 * MINUTE;
const LINEUP_UNTIL_MS = 10 * MINUTE;
const LINEUP_EVERY_MS = 10 * MINUTE;
const lineupChecks = ((globalThis as unknown as { lineupChecks?: Map<number, number> }).lineupChecks ??= new Map());

/** E'lon qilingan tarkiblar (yuborilgan deb belgilangan). Faqat kimgadir kerak o'yinlar tekshiriladi. */
async function dueLineups(now: number, recipients: User[]) {
  const pending = await db
    .select()
    .from(matches)
    .where(
      and(
        eq(matches.lineupSent, false),
        gte(matches.kickoff, new Date(now - LINEUP_UNTIL_MS)),
        lte(matches.kickoff, new Date(now + LINEUP_FROM_MS)),
      ),
    );
  const found: { m: Match; data: NonNullable<Awaited<ReturnType<typeof fetchLineups>>> }[] = [];
  for (const m of pending) {
    if (OFF_STATUSES.includes(m.status) || isFinished(m.status)) continue;
    if (!recipients.some((u) => wants(u, "soon", m))) continue;
    const last = lineupChecks.get(m.id);
    if (last && now - last < LINEUP_EVERY_MS) continue;
    lineupChecks.set(m.id, now);
    const data = await fetchLineups(m, (await teamInfo(m)).names);
    if (data && (await claim(m, "lineup"))) found.push({ m, data });
  }
  return found;
}

/** Jamoalarning to'liq nomlari (API-Football'da qidirish uchun) va qisqa belgilari. */
async function teamInfo(m: Match) {
  const ids = [m.homeId, m.awayId].filter((id) => id !== null);
  const rows = ids.length ? await db.select().from(teams).where(inArray(teams.id, ids)) : [];
  const team = (id: number | null) => rows.find((t) => t.id === id);
  return {
    names: {
      home: team(m.homeId)?.name ?? m.homeName,
      away: team(m.awayId)?.name ?? m.awayName,
    },
    labels: {
      home: team(m.homeId)?.tla ?? m.homeName.slice(0, 3).toUpperCase(),
      away: team(m.awayId)?.tla ?? m.awayName.slice(0, 3).toUpperCase(),
    } satisfies TeamLabels,
  };
}

/** Tugagan o'yinlar tafsilotlari: har bir o'yin uchun API'ga bir marta murojaat qilinadi. */
function endDetails() {
  const cache = new Map<number, Promise<{ data: MatchDetails | null; labels: TeamLabels }>>();
  return (m: Match) => {
    let entry = cache.get(m.id);
    if (!entry) {
      entry = teamInfo(m).then(async ({ names, labels }) => {
        const data = await fetchMatchDetails(m, names);
        // Mini app'dagi o'yin sahifasi shu ma'lumotni qayta so'ramasdan ko'rsatadi.
        if (data) await saveMatchDetails(m.id, data);
        return { data, labels };
      });
      cache.set(m.id, entry);
    }
    return entry;
  };
}
