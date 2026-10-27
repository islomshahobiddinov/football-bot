import { and, eq } from "drizzle-orm";
import { sendNotification, type InlineKeyboard } from "./bot";
import { csCache, db, ensureSchema, kv, mmaEvents, users } from "./db";
import { DAY_MS, weightLabel } from "./format";
import { hasUzbek, mmaFightText, mmaResultsText, mmaSoonText } from "./mma-messages";
import type { MmaEvent, MmaEventSummary, MmaFight, MmaFighter, MmaStatus } from "./types";
import { ownerTelegramId } from "./users";

// UFC — ESPN'ning ochiq (norasmiy) API'si, kalitsiz.
const ESPN = "https://site.api.espn.com/apis/site/v2/sports/mma/ufc";
const ESPN_CORE = "https://sports.core.api.espn.com/v2/sports/mma/leagues/ufc";
// Octagon — ligasining rasmiy sayti: turnirlar ro'yxati JSON'da, jang kartasi turnir sahifasida (HTML).
const OCTAGON = "https://octagonleague.com";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const SYNC_MS = 2 * MINUTE;
// UFC kalendaridagi vaqt — taxminan asosiy kard; dastlabki janglar shundan ~3 soat oldin boshlanadi.
const PRELIMS_MS = 3 * HOUR;
// Octagon natijalarni saytga turnirdan bir necha kun (ba'zan 2 hafta) keyin kiritadi.
const OCTAGON_RESULTS_MS = 30 * DAY_MS;
const OCTAGON_LENGTH_MS = 6 * HOUR;

async function fetchText(url: string, init?: RequestInit): Promise<string> {
  const res = await fetch(url, {
    ...init,
    headers: { "User-Agent": UA, ...init?.headers },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`${res.status}: ${url}`);
  return res.text();
}

const fetchJson = async <T>(url: string, init?: RequestInit) => JSON.parse(await fetchText(url, init)) as T;

/** Keshlangan so'rov (cs_cache jadvali, "mma:" kalitlari); manba ishlamasa — eskisi. */
async function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T | null> {
  await ensureSchema();
  const row = await db.query.csCache.findFirst({ where: eq(csCache.key, `mma:${key}`) });
  if (row && Date.now() - row.fetchedAt.getTime() < ttl) return row.data as T;
  try {
    const data = await load();
    const values = { key: `mma:${key}`, data, fetchedAt: new Date() };
    await db.insert(csCache).values(values).onConflictDoUpdate({ target: csCache.key, set: values });
    return data;
  } catch (err) {
    console.warn(`MMA (${key}):`, err);
    return (row?.data as T) ?? null;
  }
}

function statusByTime(start: number, end: number): MmaStatus {
  const now = Date.now();
  return now < start ? "pre" : now < end ? "live" : "done";
}

/** "UFC 334: Gane vs. Hokit" → ["UFC 334", "Gane vs. Hokit"]. */
function splitName(label: string): [string, string | null] {
  const i = label.indexOf(": ");
  return i > 0 ? [label.slice(0, i).trim(), label.slice(i + 2).trim()] : [label.trim(), null];
}

/** G'alaba usuli: "KO/TKO (Punches)", "Submission", "Hakamlar qarori (ovozlar boʻlinib)". */
export function methodLabel(name: string, detail?: string | null): string {
  const n = name.toLowerCase();
  let label: string;
  if (/dec|reshenie|решени/.test(n)) {
    label = /split/.test(n)
      ? "Hakamlar qarori (ovozlar boʻlinib)"
      : /majority/.test(n)
        ? "Hakamlar qarori (koʻpchilik ovozi)"
        : "Hakamlar qarori";
  } else if (/ko|ко/.test(n)) label = "KO/TKO";
  else if (/sub/.test(n)) label = "Submission";
  else if (/draw|ничья/.test(n)) label = "Durang";
  else if (/dq|disq/.test(n)) label = "Diskvalifikatsiya";
  else if (/no contest|^nc$/.test(n)) label = "Natijasiz";
  else label = name.trim();
  return detail ? `${label} (${detail})` : label;
}

// ---- UFC (ESPN) ---------------------------------------------------------------

type EspnCompetitor = {
  order: number;
  winner?: boolean;
  athlete: { displayName: string; flag?: { alt?: string } };
  records?: { summary?: string }[];
};

type EspnCompetition = {
  id: string;
  date: string;
  type?: { abbreviation?: string };
  venue?: { fullName?: string; address?: { city?: string; country?: string } };
  competitors: EspnCompetitor[];
  status: { period?: number; displayClock?: string; type: { state: "pre" | "in" | "post" } };
};

type EspnEvent = {
  id: string;
  name: string;
  date: string;
  competitions: EspnCompetition[];
  links?: { href: string; rel?: string[] }[];
};

type EspnScoreboard = {
  leagues?: { calendar?: { label: string; startDate: string; endDate: string; event: { $ref: string } }[] }[];
  events?: EspnEvent[];
};

type UfcCalendarItem = { espnId: string; label: string; start: number; end: number };

/** Mavsum turnirlari (ESPN kalendari), 6 soat keshlanadi. */
const ufcCalendar = () =>
  cached<UfcCalendarItem[]>("ufc:calendar", 6 * HOUR, async () => {
    const data = await fetchJson<EspnScoreboard>(`${ESPN}/scoreboard`);
    return (data.leagues?.[0]?.calendar ?? []).flatMap((c) => {
      const espnId = c.event.$ref.match(/events\/(\d+)/)?.[1];
      // Dana White's Contender Series — UFC turniri emas (saralash shousi).
      if (!espnId || /contender series/i.test(c.label)) return [];
      return [{ espnId, label: c.label, start: Date.parse(c.startDate), end: Date.parse(c.endDate) }];
    });
  });

function ufcSummary(c: UfcCalendarItem): MmaEventSummary {
  const [name, headline] = splitName(c.label);
  return {
    id: `ufc-${c.espnId}`,
    promo: "ufc",
    name,
    headline,
    date: c.start,
    status: statusByTime(c.start - PRELIMS_MS, c.end),
  };
}

/** Tugagan jang natijasi (usul) — o'zgarmaydi, uzoq keshlanadi. */
const ufcResult = (eventId: string, compId: string) =>
  cached(`ufc:result:${compId}`, 30 * DAY_MS, async () => {
    const s = await fetchJson<{ result?: { displayName?: string; description?: string } }>(
      `${ESPN_CORE}/events/${eventId}/competitions/${compId}/status`,
    );
    // Natija hali kiritilmagan bo'lsa keshlanmaydi.
    if (!s.result?.displayName) throw new Error("natija hali kiritilmagan");
    return { name: s.result.displayName, detail: s.result.description ?? null };
  });

function ufcFighter(c: EspnCompetitor): MmaFighter {
  return { name: c.athlete.displayName, country: c.athlete.flag?.alt ?? null, record: c.records?.[0]?.summary ?? null };
}

async function ufcEvent(espnId: string): Promise<MmaEvent | null> {
  const cal = (await ufcCalendar())?.find((c) => c.espnId === espnId);
  if (!cal) return null;
  const byTime = statusByTime(cal.start - PRELIMS_MS, cal.end);
  const ttl =
    byTime === "live"
      ? MINUTE
      : byTime === "done"
        ? 6 * HOUR
        : cal.start - Date.now() < DAY_MS
          ? 10 * MINUTE
          : HOUR;
  const raw = await cached(`ufc:event:${espnId}`, ttl, async () => {
    // ESPN sanani AQSh vaqtida hisoblaydi — atrofdagi kunlar ham so'raladi.
    const day = (t: number) => new Date(t).toISOString().slice(0, 10).replace(/-/g, "");
    const data = await fetchJson<EspnScoreboard>(
      `${ESPN}/scoreboard?dates=${day(cal.start - DAY_MS)}-${day(cal.start + DAY_MS)}`,
    );
    const event = data.events?.find((e) => e.id === espnId);
    if (!event) throw new Error(`UFC turniri topilmadi: ${espnId}`);
    return event;
  });
  if (!raw) return null;

  // Asosiy kard — eng kech boshlanadigan janglar guruhi; ESPN janglarni boshlanish tartibida beradi.
  const competitions = [...raw.competitions].reverse();
  const mainTime = Math.max(...competitions.map((c) => Date.parse(c.date)));
  const fights = await Promise.all(
    competitions.map(async (c): Promise<MmaFight> => {
      const [a, b] = [...c.competitors].sort((x, y) => x.order - y.order);
      const state = c.status.type.state;
      const status: MmaStatus = state === "in" ? "live" : state === "post" ? "done" : "pre";
      const result = status === "done" ? await ufcResult(raw.id, c.id) : null;
      return {
        id: c.id,
        card: Date.parse(c.date) >= mainTime ? "main" : "prelims",
        weight: weightLabel(c.type?.abbreviation),
        title: null,
        status,
        fighters: [ufcFighter(a), ufcFighter(b)],
        winner: a.winner ? 0 : b.winner ? 1 : null,
        method: result ? methodLabel(result.name, result.detail) : null,
        round: status === "done" ? (c.status.period ?? null) : null,
        time: status === "done" ? (c.status.displayClock ?? null) : null,
      };
    }),
  );

  const venue = competitions[0]?.venue;
  const [name, headline] = splitName(raw.name);
  return {
    id: `ufc-${raw.id}`,
    promo: "ufc",
    name,
    headline,
    date: Number.isFinite(mainTime) ? mainTime : cal.start,
    status: fightsStatus(fights) ?? byTime,
    location: [venue?.fullName, venue?.address?.city].filter(Boolean).join(", ") || null,
    url:
      raw.links?.find((l) => l.rel?.includes("summary"))?.href ??
      `https://www.espn.com/mma/fightcenter/_/id/${raw.id}/league/ufc`,
    stream: null,
    fights,
  };
}

/** Janglar holatidan turnir holati; janglar bo'lmasa — null. */
function fightsStatus(fights: MmaFight[]): MmaStatus | null {
  if (!fights.length) return null;
  if (fights.every((f) => f.status === "done")) return "done";
  if (fights.some((f) => f.status !== "pre")) return "live";
  return "pre";
}

// ---- Octagon (octagonleague.com) ------------------------------------------------

type OctTurnir = {
  name: string;
  url: string;
  title?: string | null;
  description?: string | null;
  location?: string | null;
  /** Mahalliy vaqt: "2026-11-10 17:00:00". */
  date_turnir: string;
  streem_url?: string | null;
  general_event?: { name?: string | null } | null;
};

/** Yil turnirlari (sayt sahifalamaydi — hammasi bitta javobda). */
const octagonYear = (year: number) =>
  cached<OctTurnir[]>(`oct:year:${year}`, year < new Date().getUTCFullYear() ? DAY_MS : HOUR, () =>
    fetchJson<OctTurnir[]>(`${OCTAGON}/api/turnir/get`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ page: 0, limit: 50, year, locale: "ru" }),
    }),
  );

async function octagonList(): Promise<OctTurnir[]> {
  const year = new Date().getUTCFullYear();
  const lists = await Promise.all([year + 1, year, year - 1].map(octagonYear));
  const seen = new Set<string>();
  return lists.flatMap((l) => l ?? []).filter((t) => t.url && !seen.has(t.url) && seen.add(t.url));
}

/** Turnir vaqti: Qozog'iston va O'zbekiston — UTC+5, Qirg'iziston — UTC+6. */
function octagonDate(t: OctTurnir): number {
  const m = t.date_turnir.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) return NaN;
  const tz = /bishkek|kyrgyz|бишкек|кыргыз/i.test(`${t.title} ${t.description} ${t.location}`) ? 6 : 5;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - tz * HOUR;
}

/** "OCTAGON 92: Daidov vs Abdullaev" → "Daidov vs Abdullaev". */
function octagonHeadline(t: OctTurnir): string | null {
  const name = t.general_event?.name;
  return name ? splitName(name)[1]?.replace(/\s+fight$/i, "") || null : null;
}

function octagonSummary(t: OctTurnir): MmaEventSummary {
  const date = octagonDate(t);
  return {
    id: `oct-${t.url}`,
    promo: "octagon",
    name: t.name.trim(),
    headline: octagonHeadline(t),
    date,
    status: statusByTime(date, date + OCTAGON_LENGTH_MS),
  };
}

const decode = (s: string) =>
  s
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/** "NURILLOHON ABDULLAEV" → "Nurillohon Abdullaev"; aralash yozilganlari o'zgarmaydi. */
const nameCase = (s: string) =>
  s.replace(/[A-Za-zА-Яа-яЁё'’]+/g, (w) => (w.length > 1 && w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w));

/** Jangchi kartasidagi maydon: "Страна", "Рекорд". */
function cardField(html: string, label: string): string | null {
  const m = html.match(new RegExp(`${label}</div>\\s*<div class="text_description_fight_cart[^"]*">([^<]*)<`));
  return m ? decode(m[1]) || null : null;
}

function titleLabel(raw: string | undefined): string | null {
  if (!raw?.trim()) return null;
  if (/времен/i.test(raw)) return "Vaqtinchalik titul uchun";
  if (/титул/i.test(raw)) return "Titul uchun";
  return decode(raw);
}

/** Turnir sahifasidagi jang kartasi: "Главное событие", "Другие поединки главного карда", "Прелимы". */
export function parseOctagonCard(html: string): MmaFight[] {
  const fights: MmaFight[] = [];
  let card: MmaFight["card"] = "main";
  for (const section of html.split("<h3>").slice(1)) {
    if (/^\s*Прелим/i.test(section)) card = "prelims";
    for (const block of section.split('<div class="block_event_general">').slice(1)) {
      // Chap jangchi — "vs_div"gacha, o'ng jangchi — undan keyin.
      const vs = block.indexOf("vs_div");
      if (vs < 0) continue;
      const left = block.slice(0, vs);
      const right = block.slice(vs);
      const fighter = (part: string): MmaFighter => ({
        name: nameCase(decode(part.match(/<h4>([\s\S]*?)<\/h4>/)?.[1] ?? "")),
        country: cardField(part, "Страна"),
        record: cardField(part, "Рекорд"),
      });
      const a = fighter(left);
      const b = fighter(right);
      if (!a.name || !b.name) continue;
      const winner = left.includes("win_result_event") ? 0 : right.includes("win_result_event") ? 1 : null;
      const draw = block.includes("draw_result");
      const method = block.match(/class="win_small">([^<]*)</)?.[1]?.trim();
      fights.push({
        id: String(fights.length + 1),
        card,
        weight: weightLabel(decode(block.match(/class="text_height">([\s\S]*?)<\/div>/)?.[1] ?? "")),
        title: titleLabel(block.match(/class="titultext">([^<]*)</)?.[1]),
        status: winner !== null || draw ? "done" : "pre",
        fighters: [a, b],
        winner,
        method: draw ? "Durang" : method ? methodLabel(method) : null,
        round: null,
        time: null,
      });
    }
  }
  return fights;
}

async function octagonEvent(slug: string): Promise<MmaEvent | null> {
  const t = (await octagonList()).find((x) => x.url === slug);
  if (!t) return null;
  const date = octagonDate(t);
  const left = date - Date.now();
  const ttl = left > DAY_MS ? 3 * HOUR : -left < OCTAGON_RESULTS_MS ? 30 * MINUTE : DAY_MS;
  const fights =
    (await cached(`oct:event:${slug}`, ttl, async () =>
      parseOctagonCard(await fetchText(`${OCTAGON}/events/${encodeURIComponent(slug)}`)),
    )) ?? [];
  const byTime = statusByTime(date, date + OCTAGON_LENGTH_MS);
  return {
    ...octagonSummary(t),
    // Natijalar kiritilgan bo'lsa — tugagan.
    status: fights.some((f) => f.status === "done") ? "done" : byTime,
    location: t.location?.trim() || null,
    url: `${OCTAGON}/events/${t.url}`,
    stream: t.streem_url || null,
    fights,
  };
}

// ---- Umumiy -------------------------------------------------------------------

async function allEvents(): Promise<MmaEventSummary[]> {
  const [ufc, octagon] = await Promise.all([ufcCalendar(), octagonList()]);
  return [...(ufc ?? []).map(ufcSummary), ...octagon.map(octagonSummary)].filter((e) => Number.isFinite(e.date));
}

/** Kelgusi (va hozir ketayotgan) hamda so'nggi turnirlar. */
export async function mmaSchedule(): Promise<{ upcoming: MmaEventSummary[]; recent: MmaEventSummary[] }> {
  const events = await allEvents();
  return {
    upcoming: events.filter((e) => e.status !== "done").sort((a, b) => a.date - b.date),
    recent: events.filter((e) => e.status === "done").sort((a, b) => b.date - a.date),
  };
}

export const isMmaEventId = (id: string) => /^(ufc-\d{1,12}|oct-[\w-]{1,50})$/.test(id);

export function mmaEvent(id: string): Promise<MmaEvent | null> {
  if (id.startsWith("ufc-")) return ufcEvent(id.slice(4));
  if (id.startsWith("oct-")) return octagonEvent(id.slice(4));
  return Promise.resolve(null);
}

// ---- Xabarlar -----------------------------------------------------------------

/** Voqeani bir marta belgilaydi: birinchi marta bo'lsa — true. */
async function claim(key: string) {
  const [row] = await db.insert(mmaEvents).values({ key }).onConflictDoNothing().returning({ key: mmaEvents.key });
  return !!row;
}

type Notice =
  | { type: "soon"; event: MmaEvent }
  | { type: "fight"; event: MmaEvent; fight: MmaFight }
  | { type: "end"; event: MmaEvent };

/** Rejalashtiruvchi har daqiqada chaqiradi: 2 daqiqada bir turnirlarni tekshiradi. */
export async function runMma(): Promise<number> {
  await ensureSchema();
  const last = Number((await db.query.kv.findFirst({ where: eq(kv.key, "mmaLastSync") }))?.value ?? 0);
  if (Date.now() - last < SYNC_MS) return 0;
  const value = String(Date.now());
  await db.insert(kv).values({ key: "mmaLastSync", value }).onConflictDoUpdate({ target: kv.key, set: { value } });
  // Birinchi ishga tushganda tugagan janglar va turnirlar yuborilmaydi, faqat belgilanadi.
  const silent = await claim("init");

  const now = Date.now();
  const active = (await allEvents()).filter((e) =>
    e.promo === "ufc"
      ? now > e.date - PRELIMS_MS - 2 * HOUR && now < e.date + 12 * HOUR
      : now > e.date - 2 * HOUR && now < e.date + OCTAGON_RESULTS_MS,
  );

  const notices: Notice[] = [];
  for (const summary of active) {
    const event = await mmaEvent(summary.id);
    if (!event) continue;
    if (now >= event.date - HOUR && now < event.date && (await claim(`soon:${event.id}`))) {
      notices.push({ type: "soon", event });
    }
    // UFC: har bir tugagan jang (asosiy kard va o'zbek jangchilari) — ESPN jonli yangilaydi.
    if (event.promo === "ufc") {
      for (const fight of event.fights) {
        if (fight.status !== "done") continue;
        const key = `${event.id}:${fight.id}`;
        // Usul ESPN'ga biroz kechikib tushadi — bir tekshiruv kutiladi.
        if (!fight.method && (await claim(`wait:${key}`))) continue;
        if ((await claim(`fight:${key}`)) && !silent && (fight.card === "main" || hasUzbek(fight))) {
          notices.push({ type: "fight", event, fight });
        }
      }
    }
    if (event.status === "done" && event.fights.some((f) => f.status === "done") && (await claim(`end:${event.id}`)) && !silent) {
      notices.push({ type: "end", event });
    }
  }
  if (!notices.length) return 0;

  const owner = ownerTelegramId();
  const list = await db
    .select()
    .from(users)
    .where(and(eq(users.blocked, false), owner ? eq(users.telegramId, owner) : undefined));
  let sent = 0;
  for (const user of list) {
    for (const n of notices) {
      if (!(n.event.promo === "ufc" ? user.mmaUfc : user.mmaOctagon)) continue;
      if (n.type === "fight" && !user.mmaFights) continue;
      const text =
        n.type === "soon" ? mmaSoonText(n.event) : n.type === "fight" ? mmaFightText(n.event, n.fight) : mmaResultsText(n.event);
      const keyboard: InlineKeyboard | undefined = isMmaEventId(n.event.id)
        ? [[{ text: "🥊 Jang kartasi", callback_data: `mme:${n.event.id}` }]]
        : undefined;
      const result = await sendNotification(user.telegramId, text, keyboard);
      if (result === "ok") sent++;
      if (result === "blocked") {
        await db.update(users).set({ blocked: true }).where(eq(users.id, user.id));
        break;
      }
      await new Promise((r) => setTimeout(r, 40));
    }
  }
  return sent;
}
