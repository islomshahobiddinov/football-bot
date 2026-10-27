import { and, eq, gte, like, lte, or } from "drizzle-orm";
import { appButton, editMessage, sendTrackedNotification, type InlineKeyboard } from "./bot";
import { csMapInfo, mapNamesEnabled, type MapInfo } from "./cs-maps";
import {
  csEditedText,
  csMapEndText,
  csMapStartText,
  csMatchEndText,
  csNotificationText,
  decidesMatch,
  finishedMaps,
  type CsNotifyKind,
} from "./cs-messages";
import { csCache, csMatches, db, ensureSchema, users, type CsMatch, type User } from "./db";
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

/** Xarita xabarlari: natija (`csNotifyMaps`) yoki boshlanishi (`csNotifyMapStart`). */
function wantsMaps(user: User, m: CsMatch, kind: "end" | "start" = "end") {
  const enabled = kind === "end" ? user.csNotifyMaps : user.csNotifyMapStart;
  if (!enabled || !user.csTiers.includes(m.tier)) return false;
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

/**
 * Jonli o'yinda yangi boshlangan xarita (bir marta). 1-xarita alohida yuborilmaydi — u
 * "O'yin boshlandi" xabarida; kechikib bilingan (allaqachon tugagan) xaritalar ham.
 */
async function dueMapStart(m: CsMatch): Promise<number | null> {
  const current = Math.max(0, ...m.games.filter((g) => g.status === "running").map((g) => g.position));
  if (current <= m.mapsStarted) return null;
  const [row] = await db
    .update(csMatches)
    .set({ mapsStarted: current })
    .where(and(eq(csMatches.id, m.id), eq(csMatches.mapsStarted, m.mapsStarted)))
    .returning({ id: csMatches.id });
  return row && csIsLive(m.status) && current >= 2 ? current : null;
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
  const mapStarts: { m: CsMatch; position: number }[] = [];
  for (const m of candidates) {
    for (const event of dueEvents(m, now)) {
      if ((await claim(m, event.kind)) && event.send) toSend[event.kind].push(m);
    }
    maps.push(...(await dueMaps(m)));
    const started = await dueMapStart(m);
    if (started) mapStarts.push({ m, position: started });
  }
  const app = appButton("📱 CS2 o'yinlari", "/cs2");
  const keyboard: InlineKeyboard | undefined = app ? [[app]] : undefined;
  // Xarita nomlari va raundlar (bo3.gg) — har bir o'yin uchun bir marta, faqat kerak bo'lsa.
  const infos = new Map<number, Promise<Map<number, MapInfo>>>();
  const mapInfo = (m: CsMatch) => {
    if (!infos.has(m.id)) infos.set(m.id, csMapInfo(m));
    return infos.get(m.id)!;
  };
  await completePendingEdits(mapInfo, keyboard);
  if (!toSend.soon.length && !toSend.start.length && !toSend.end.length && !maps.length && !mapStarts.length) {
    return 0;
  }

  // Xabarlar faqat bot egasiga (OWNER_TELEGRAM_ID) ketadi.
  const owner = ownerTelegramId();
  const list = await db
    .select()
    .from(users)
    .where(and(eq(users.blocked, false), owner ? eq(users.telegramId, owner) : undefined));

  let sent = 0;
  for (const user of list) {
    // `position` bo'lsa — raundlar keyin kelsa xabar tahrirlanadi (null — yakuniy xabar).
    const items: { text: string; edit?: { m: CsMatch; position: number | null } }[] = [];
    for (const { m, position } of maps) {
      if (!wantsMaps(user, m)) continue;
      const info = await mapInfo(m);
      items.push({
        text: csMapEndText(m, position, user, info),
        edit: roundsMissing(m, info, position) ? { m, position } : undefined,
      });
    }
    for (const { m, position } of mapStarts) {
      if (wantsMaps(user, m, "start")) items.push({ text: csMapStartText(m, position, user, await mapInfo(m)) });
    }
    // Har bir tugagan o'yin xaritalar bilan alohida xabarda.
    for (const m of toSend.end) {
      if (!wants(user, "end", m)) continue;
      const info = await mapInfo(m);
      items.push({
        text: csMatchEndText(m, user, info),
        edit: roundsMissing(m, info, null) ? { m, position: null } : undefined,
      });
    }
    for (const kind of ["start", "soon"] as const) {
      const games = toSend[kind].filter((m) => wants(user, kind, m));
      if (!games.length) continue;
      // "Boshlandi" xabarida 1-xarita nomi (bo3.gg'da tanlangan bo'lsa).
      const firstMaps = new Map<number, string>();
      if (kind === "start") {
        for (const m of games) {
          const map = (await mapInfo(m)).get(1)?.map;
          if (map) firstMaps.set(m.id, map);
        }
      }
      items.push({ text: csNotificationText(kind, games, user, firstMaps) });
    }

    for (const { text, edit } of items) {
      const { status, messageId } = await sendTrackedNotification(user.telegramId, text, keyboard);
      if (status === "ok") sent++;
      if (status === "blocked") {
        await db.update(users).set({ blocked: true }).where(eq(users.id, user.id));
        break;
      }
      if (edit && messageId !== null) {
        const pending: PendingEdit = {
          matchId: edit.m.id,
          position: edit.position,
          userId: user.id,
          chatId: user.telegramId,
          messageId,
          until: Date.now() + EDIT_WAIT_MS,
        };
        const key = `edit:${edit.m.id}:${edit.position ?? "end"}:${user.id}`;
        await db
          .insert(csCache)
          .values({ key, data: pending, fetchedAt: new Date() })
          .onConflictDoUpdate({ target: csCache.key, set: { data: pending, fetchedAt: new Date() } });
      }
      // Telegram cheklovi: sekundiga ~30 xabar.
      await new Promise((r) => setTimeout(r, 40));
    }
  }
  return sent;
}

// bo3.gg raundlar hisobini kechikib yozishi mumkin (o'yin tugagach ~15 daqiqagacha): xabar darhol
// ketadi, hisob kelgach — tahrirlanadi. Shuncha vaqtdan keyin kutilmaydi.
const EDIT_WAIT_MS = 40 * MINUTE;

type PendingEdit = {
  matchId: number;
  /** Xarita tartib raqami; null — "O'yin tugadi" xabari. */
  position: number | null;
  userId: number;
  chatId: string;
  messageId: number;
  until: number;
};

/** Tugagan xarita(lar)ning raundlari hali yo'qmi (bo3.gg yoqilgan bo'lsa). */
function roundsMissing(m: CsMatch, info: Map<number, MapInfo>, position: number | null) {
  if (!mapNamesEnabled()) return false;
  const positions = position === null ? finishedMaps(m).map((g) => g.position) : [position];
  return positions.some((p) => !info.get(p)?.rounds);
}

/**
 * Raundlarsiz yuborilgan xabarlarni hisob kelgach yangilaydi va asl xabarga javob yuboradi —
 * Telegram tahrir haqida bildirishnoma bermaydi.
 */
async function completePendingEdits(
  mapInfo: (m: CsMatch) => Promise<Map<number, MapInfo>>,
  keyboard: InlineKeyboard | undefined,
) {
  const rows = await db.select().from(csCache).where(like(csCache.key, "edit:%"));
  for (const row of rows) {
    const p = row.data as PendingEdit;
    const drop = () => db.delete(csCache).where(eq(csCache.key, row.key));
    const m = await db.query.csMatches.findFirst({ where: eq(csMatches.id, p.matchId) });
    const user = await db.query.users.findFirst({ where: eq(users.id, p.userId) });
    if (!m || !user || Date.now() > p.until) {
      await drop();
      continue;
    }
    const info = await mapInfo(m);
    if (roundsMissing(m, info, p.position)) continue;
    const text = p.position === null ? csMatchEndText(m, user, info) : csMapEndText(m, p.position, user, info);
    const edited = await editMessage(p.chatId, p.messageId, text, keyboard);
    await drop();
    if (edited && !user.blocked) {
      const { status } = await sendTrackedNotification(p.chatId, csEditedText(m, p.position, user, info), undefined, p.messageId);
      if (status === "blocked") await db.update(users).set({ blocked: true }).where(eq(users.id, user.id));
    }
  }
}
