import { and, eq, gte, lte, or } from "drizzle-orm";
import { appButton, sendNotification, type InlineKeyboard } from "./bot";
import { csMapInfo, type MapInfo } from "./cs-maps";
import {
  csMapEndText,
  csMatchEndText,
  csNotificationText,
  decidesMatch,
  finishedMaps,
  type CsNotifyKind,
} from "./cs-messages";
import { csMatches, db, ensureSchema, users, type CsMatch, type User } from "./db";
import { CS_OFF_STATUSES, csIsFinished, csIsLive, csIsUpcoming } from "./format";
import { ownerTelegramId } from "./users";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// CS2 o'yinlari ko'pincha kechikadi: "boshlandi" faqat API statusi bo'yicha, shuncha vaqt kutiladi.
const LATE_START_MS = 12 * HOUR;
// Eskirgan xabarlar ketmasligi uchun (masalan server o'chiq bo'lgan bo'lsa).
const START_STALE_MS = 45 * MINUTE;
const END_STALE_MS = 3 * HOUR;

const FLAG = { soon: csMatches.soonSent, start: csMatches.startSent, end: csMatches.endSent } as const;
const FIELD = { soon: "soonSent", start: "startSent", end: "endSent" } as const;

/** Bir vaqtda bir necha jarayon ishlasa ham har bir xabar bir marta ketishi uchun. */
async function claim(m: CsMatch, kind: CsNotifyKind) {
  const [row] = await db
    .update(csMatches)
    .set({ [FIELD[kind]]: true })
    .where(and(eq(csMatches.id, m.id), eq(FLAG[kind], false)))
    .returning({ id: csMatches.id });
  return !!row;
}

/** Shu o'yin uchun hozir qaysi xabar(lar) kerak; `send: false` — faqat belgilanadi. */
function dueEvents(m: CsMatch, now: number): { kind: CsNotifyKind; send: boolean }[] {
  const kickoff = m.kickoff.getTime();
  const events: { kind: CsNotifyKind; send: boolean }[] = [];
  // Qoldirilgan o'yin keyin yangi vaqt bilan qaytadi — xabarlar o'shanda ketadi.
  if (m.status === "postponed") return events;
  const canceled = CS_OFF_STATUSES.includes(m.status);

  if (!m.soonSent) {
    if (csIsUpcoming(m.status) && kickoff - now <= HOUR) events.push({ kind: "soon", send: kickoff > now });
    else if (!csIsUpcoming(m.status)) events.push({ kind: "soon", send: false });
  }
  if (!m.startSent) {
    if (csIsLive(m.status)) {
      events.push({ kind: "start", send: now - (m.beginAt?.getTime() ?? now) < START_STALE_MS });
    } else if (csIsFinished(m.status) || canceled || now > kickoff + LATE_START_MS) {
      events.push({ kind: "start", send: false });
    }
  }
  if (!m.endSent) {
    if (csIsFinished(m.status)) events.push({ kind: "end", send: now - (m.endAt?.getTime() ?? now) < END_STALE_MS });
    else if (canceled || now > kickoff + LATE_START_MS) events.push({ kind: "end", send: false });
  }
  return events;
}

function wants(user: User, kind: CsNotifyKind, m: CsMatch) {
  const enabled = kind === "soon" ? user.notifySoon : kind === "start" ? user.notifyStart : user.notifyEnd;
  if (!enabled || !user.csTiers.includes(m.tier)) return false;
  if (!user.onlyFavorites) return true;
  return [m.team1Id, m.team2Id].some((id) => id !== null && user.csFavorites.includes(id));
}

function wantsMaps(user: User, m: CsMatch) {
  if (!user.csNotifyMaps || !user.csTiers.includes(m.tier)) return false;
  if (!user.onlyFavorites) return true;
  return [m.team1Id, m.team2Id].some((id) => id !== null && user.csFavorites.includes(id));
}

/**
 * Jonli o'yinda yangi tugagan xaritalar (har biri bir marta). O'yinni hal qilgan xarita va
 * tugagan o'yinlar xaritalari yuborilmaydi — ular "O'yin tugadi" xabarida keladi.
 */
async function dueMaps(m: CsMatch): Promise<{ m: CsMatch; position: number }[]> {
  const done = finishedMaps(m);
  if (done.length <= m.mapsSent) return [];
  const [row] = await db
    .update(csMatches)
    .set({ mapsSent: done.length })
    .where(and(eq(csMatches.id, m.id), eq(csMatches.mapsSent, m.mapsSent)))
    .returning({ id: csMatches.id });
  if (!row || !csIsLive(m.status) || m.bestOf < 2) return [];
  return done
    .slice(m.mapsSent)
    .filter((g) => !decidesMatch(m, g.position))
    .map((g) => ({ m, position: g.position }));
}

/** Rejalashtiruvchi har daqiqada chaqiradi. Yuborilgan xabarlar sonini qaytaradi. */
export async function runCsNotifications(): Promise<number> {
  await ensureSchema();
  const now = Date.now();
  const candidates = await db
    .select()
    .from(csMatches)
    .where(
      and(
        gte(csMatches.kickoff, new Date(now - LATE_START_MS - HOUR)),
        lte(csMatches.kickoff, new Date(now + HOUR)),
        or(eq(csMatches.soonSent, false), eq(csMatches.startSent, false), eq(csMatches.endSent, false)),
      ),
    );

  const toSend: Record<CsNotifyKind, CsMatch[]> = { soon: [], start: [], end: [] };
  const maps: { m: CsMatch; position: number }[] = [];
  for (const m of candidates) {
    for (const event of dueEvents(m, now)) {
      if ((await claim(m, event.kind)) && event.send) toSend[event.kind].push(m);
    }
    maps.push(...(await dueMaps(m)));
  }
  if (!toSend.soon.length && !toSend.start.length && !toSend.end.length && !maps.length) return 0;

  // Xabarlar faqat bot egasiga (OWNER_TELEGRAM_ID) ketadi.
  const owner = ownerTelegramId();
  const list = await db
    .select()
    .from(users)
    .where(and(eq(users.blocked, false), owner ? eq(users.telegramId, owner) : undefined));

  const app = appButton("📱 CS2 o'yinlari", "/cs2");
  const keyboard: InlineKeyboard | undefined = app ? [[app]] : undefined;
  // Xarita nomlari va raundlar (bo3.gg) — har bir o'yin uchun bir marta, faqat kerak bo'lsa.
  const infos = new Map<number, Promise<Map<number, MapInfo>>>();
  const mapInfo = (m: CsMatch) => {
    if (!infos.has(m.id)) infos.set(m.id, csMapInfo(m));
    return infos.get(m.id)!;
  };
  let sent = 0;
  for (const user of list) {
    const texts: string[] = [];
    for (const { m, position } of maps) {
      if (wantsMaps(user, m)) texts.push(csMapEndText(m, position, user, await mapInfo(m)));
    }
    // Har bir tugagan o'yin xaritalar bilan alohida xabarda.
    for (const m of toSend.end) {
      if (wants(user, "end", m)) texts.push(csMatchEndText(m, user, await mapInfo(m)));
    }
    for (const kind of ["start", "soon"] as const) {
      const games = toSend[kind].filter((m) => wants(user, kind, m));
      if (games.length) texts.push(csNotificationText(kind, games, user));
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
