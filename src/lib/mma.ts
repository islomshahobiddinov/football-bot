import { and, eq, inArray } from "drizzle-orm";
import { sendNotification, type InlineKeyboard } from "./bot";
import { csCache, db, ensureSchema, kv, mmaEvents, users } from "./db";
import { DAY_MS, isUzbek, weightLabel } from "./format";
import { hasUzbek, mmaFightText, mmaResultsText, mmaSoonText } from "./mma-messages";
import type { MmaEvent, MmaEventSummary, MmaFight, MmaFighter, MmaPromo, MmaStatus } from "./types";
import { ownerTelegramId } from "./users";

// UFC va PFL — ESPN'ning ochiq (norasmiy) API'si, kalitsiz. (KSW'ni ESPN 2024-yil oxiridan yangilamaydi.)
type EspnPromo = Exclude<MmaPromo, "octagon" | "boxing">;
const ESPN_PROMOS: EspnPromo[] = ["ufc", "pfl"];
const espnSite = (promo: EspnPromo) => `https://site.api.espn.com/apis/site/v2/sports/mma/${promo}`;
const espnCore = (promo: EspnPromo) => `https://sports.core.api.espn.com/v2/sports/mma/leagues/${promo}`;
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

// ---- UFC, PFL (ESPN) ----------------------------------------------------------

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

type EspnCalendarItem = { espnId: string; label: string; start: number; end: number };

/** Mavsum turnirlari (ESPN kalendari), 6 soat keshlanadi. */
const espnCalendar = (promo: EspnPromo) =>
  cached<EspnCalendarItem[]>(`${promo}:calendar`, 6 * HOUR, async () => {
    const data = await fetchJson<EspnScoreboard>(`${espnSite(promo)}/scoreboard`);
    return (data.leagues?.[0]?.calendar ?? []).flatMap((c) => {
      const espnId = c.event.$ref.match(/events\/(\d+)/)?.[1];
      // Dana White's Contender Series — UFC turniri emas (saralash shousi).
      if (!espnId || /contender series/i.test(c.label)) return [];
      return [{ espnId, label: c.label, start: Date.parse(c.startDate), end: Date.parse(c.endDate) }];
    });
  });

function espnSummary(promo: EspnPromo, c: EspnCalendarItem): MmaEventSummary {
  const [name, headline] = splitName(c.label);
  return {
    id: `${promo}-${c.espnId}`,
    promo,
    name,
    headline,
    date: c.start,
    status: statusByTime(c.start - PRELIMS_MS, c.end),
  };
}

/** Tugagan jang natijasi (usul) — o'zgarmaydi, uzoq keshlanadi. */
const espnResult = (promo: EspnPromo, eventId: string, compId: string) =>
  cached(`${promo}:result:${compId}`, 30 * DAY_MS, async () => {
    const s = await fetchJson<{ result?: { displayName?: string; description?: string } }>(
      `${espnCore(promo)}/events/${eventId}/competitions/${compId}/status`,
    );
    // Natija hali kiritilmagan bo'lsa keshlanmaydi.
    if (!s.result?.displayName) throw new Error("natija hali kiritilmagan");
    return { name: s.result.displayName, detail: s.result.description ?? null };
  });

function espnFighter(c: EspnCompetitor): MmaFighter {
  return { name: c.athlete.displayName, country: c.athlete.flag?.alt ?? null, record: c.records?.[0]?.summary ?? null };
}

async function espnEvent(promo: EspnPromo, espnId: string): Promise<MmaEvent | null> {
  const cal = (await espnCalendar(promo))?.find((c) => c.espnId === espnId);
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
  const raw = await cached(`${promo}:event:${espnId}`, ttl, async () => {
    // ESPN sanani AQSh vaqtida hisoblaydi — atrofdagi kunlar ham so'raladi.
    const day = (t: number) => new Date(t).toISOString().slice(0, 10).replace(/-/g, "");
    const data = await fetchJson<EspnScoreboard>(
      `${espnSite(promo)}/scoreboard?dates=${day(cal.start - DAY_MS)}-${day(cal.start + DAY_MS)}`,
    );
    const event = data.events?.find((e) => e.id === espnId);
    if (!event) throw new Error(`${promo.toUpperCase()} turniri topilmadi: ${espnId}`);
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
      const result = status === "done" ? await espnResult(promo, raw.id, c.id) : null;
      return {
        id: c.id,
        card: Date.parse(c.date) >= mainTime ? "main" : "prelims",
        weight: weightLabel(c.type?.abbreviation),
        title: null,
        status,
        fighters: [espnFighter(a), espnFighter(b)],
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
    id: `${promo}-${raw.id}`,
    promo,
    name,
    headline,
    date: Number.isFinite(mainTime) ? mainTime : cal.start,
    status: fightsStatus(fights) ?? byTime,
    location: [venue?.fullName, venue?.address?.city].filter(Boolean).join(", ") || null,
    url:
      raw.links?.find((l) => l.rel?.includes("summary"))?.href ??
      `https://www.espn.com/mma/fightcenter/_/id/${raw.id}/league/${promo}`,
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

// ---- Boks (Boxerbook) -----------------------------------------------------------

// Boxerbook — ochiq boks ma'lumotlari, kalitsiz (daqiqasiga 60 ta so'rov). Litsenziya ODbL:
// "Contains data from Boxerbook (https://boxerbook.com), © QuadroM LLC, licensed under ODbL".
const BOXERBOOK = "https://boxerbook.com/v1";
// Natijalar rasmiy manbadan tasdiqlanib kiritiladi — bir necha soat (ba'zan kun) kechikadi.
const BOXING_RESULTS_MS = 3 * DAY_MS;
// Bitta tekshiruvda davlati so'raladigan yangi bokschilar (limitdan oshmaslik uchun).
const BOXER_LOOKUPS = 30;
// Asosiy tashkilotlar kamarlari (mintaqaviy — "Asia", "Silver" va h.k. — hisobga olinmaydi).
const MAJOR_TITLE = /\b(WBC|WBA|IBF|WBO|Ring|undisputed)\b/i;
const MINOR_TITLE =
  /\b(asia|asian|continental|international|intercontinental|silver|youth|oriental|regional|NABF|NABO|USBA|EBU|OPBF|commonwealth|british|european)\b/i;
// Yirik translyatsiya platformalari (mahalliy striming servislari emas).
const MAJOR_TV = /dazn|sky|espn|netflix|tnt|prime|paramount|showtime|fox|bbc|channel 5|ppv/i;

type BbSide = { id?: number; name: string; record: string | null };

type BbBout = {
  id: number;
  date: string;
  start_utc?: string | null;
  status: string;
  a: BbSide;
  b: BbSide;
  winner?: "a" | "b" | "draw" | "nc" | null;
  method?: string | null;
  round?: number | null;
  time?: string | null;
  division?: string | null;
  title_text?: string | null;
  event_id?: number;
};

type BbEvent = {
  id: number | null;
  date: string;
  start_utc?: string | null;
  venue: string | null;
  city: string | null;
  country: string | null;
  broadcasts: { platform: string; url: string | null }[];
  bouts: BbBout[];
  url: string;
};

const boxingSchedule = () =>
  cached<BbEvent[]>("box:schedule", 30 * MINUTE, async () =>
    (await fetchJson<{ events: BbEvent[] }>(`${BOXERBOOK}/schedule?when=30d`)).events.filter((e) => e.id !== null),
  );

const boxingResults = () =>
  cached<BbBout[]>("box:results", 30 * MINUTE, async () =>
    (await fetchJson<{ bouts: BbBout[] }>(`${BOXERBOOK}/results?days=14`)).bouts,
  );

const boxingEventDetail = (id: number, ttl: number) =>
  cached<BbEvent>(`box:event:${id}`, ttl, () => fetchJson<BbEvent>(`${BOXERBOOK}/events/${id}`));

const boutBoxers = (b: BbBout) => [b.a.id, b.b.id].filter((id): id is number => !!id);

/** Bokschilar davlati (ISO kod) — keshdan; jang ma'lumotida davlat yo'q, bokschi kartasidan olinadi. */
async function boxerCountries(ids: number[]): Promise<Map<number, string | null>> {
  if (!ids.length) return new Map();
  const rows = await db
    .select()
    .from(csCache)
    .where(inArray(csCache.key, [...new Set(ids)].map((id) => `mma:box:boxer:${id}`)));
  return new Map(rows.map((r) => [Number(r.key.split(":").pop()), (r.data as { country: string | null }).country]));
}

/** Davlati hali noma'lum bokschilarni so'raydi (bir chaqiruvda `limit` tagacha; davlat o'zgarmaydi). */
async function backfillBoxers(ids: number[], limit: number) {
  const known = await boxerCountries(ids);
  for (const id of [...new Set(ids)].filter((id) => !known.has(id)).slice(0, limit)) {
    const row = await cached(`box:boxer:${id}`, 365 * DAY_MS, async () => ({
      country: (await fetchJson<{ country?: string | null }>(`${BOXERBOOK}/boxers/${id}`)).country ?? null,
    }));
    // Xato (masalan 429 — limit) bo'lsa qolganlari keyingi tekshiruvga qoladi.
    if (!row) break;
  }
}

const DIVISIONS: Record<string, string> = {
  min: "Minimumweight",
  lfly: "Light flyweight",
  fly: "Flyweight",
  sfly: "Super flyweight",
  ban: "Bantamweight",
  sban: "Super bantamweight",
  fea: "Featherweight",
  sfea: "Super featherweight",
  lig: "Lightweight",
  slig: "Super lightweight",
  wel: "Welterweight",
  swel: "Super welterweight",
  mid: "Middleweight",
  smid: "Super middleweight",
  lhea: "Light heavyweight",
  cru: "Cruiserweight",
  bri: "Bridgerweight",
  hea: "Heavyweight",
};

/** "smid" → "Super middleweight", "w_fly" → "Flyweight (ayollar)". */
function divisionLabel(code: string | null | undefined): string | null {
  const name = code ? DIVISIONS[code.replace(/^w_/, "")] : undefined;
  if (!name) return null;
  return code!.startsWith("w_") ? `${name} (ayollar)` : name;
}

const BOX_METHODS: Record<string, string> = {
  KO: "KO (nokaut)",
  TKO: "TKO",
  RTD: "RTD (raundlar orasida taslim)",
  UD: "Hakamlar qarori (bir ovozdan)",
  SD: "Hakamlar qarori (ovozlar boʻlinib)",
  MD: "Hakamlar qarori (koʻpchilik ovozi)",
  PTS: "Ochkolar boʻyicha",
  TD: "Texnik qaror",
  DQ: "Diskvalifikatsiya",
  NC: "Natijasiz",
};

function boxingMethod(b: BbBout): string | null {
  const m = b.method ? (BOX_METHODS[b.method.toUpperCase()] ?? b.method) : null;
  if (b.winner === "draw") return m ? `Durang · ${m}` : "Durang";
  if (b.winner === "nc") return "Natijasiz";
  return m;
}

/** Asosiy jang — eng kech boshlanadigani; vaqtlar bo'lmasa — birinchi titul jangi. */
function mainBout(bouts: BbBout[]): BbBout | undefined {
  const timed = bouts.filter((b) => b.start_utc).sort((x, y) => Date.parse(y.start_utc!) - Date.parse(x.start_utc!));
  return timed[0] ?? bouts.find((b) => b.title_text) ?? bouts[0];
}

/** Asosiy jang boshlanishi; vaqti noma'lum bo'lsa — kechki 23:00 (Toshkent). */
function boxingDate(e: BbEvent): number {
  const main = mainBout(e.bouts);
  const t = Date.parse(main?.start_utc ?? e.start_utc ?? "");
  return Number.isFinite(t) ? t : Date.parse(`${e.date}T18:00:00Z`);
}

const isCancelled = (b: BbBout) => /cancel|postpon|off/i.test(b.status);

const majorTitle = (b: BbBout) => !!b.title_text && MAJOR_TITLE.test(b.title_text) && !MINOR_TITLE.test(b.title_text);

/** Kuzatiladi: asosiy tashkilot kamari, o'zbek bokschisi yoki yirik platformada translyatsiya. */
function boxingNotable(e: Pick<BbEvent, "bouts" | "broadcasts">, countries: Map<number, string | null>) {
  return (
    e.broadcasts.some((b) => MAJOR_TV.test(b.platform)) ||
    e.bouts.some((b) => majorTitle(b) || boutBoxers(b).some((id) => isUzbek(countries.get(id))))
  );
}

function boxingEventOf(e: BbEvent, countries: Map<number, string | null>): MmaEvent {
  const main = mainBout(e.bouts);
  const date = boxingDate(e);
  const side = (s: BbSide): MmaFighter => ({
    name: s.name,
    country: s.id ? (countries.get(s.id) ?? null) : null,
    record: s.record,
  });
  const ordered = [...e.bouts]
    .filter((b) => !isCancelled(b))
    .sort((x, y) => (Date.parse(y.start_utc ?? "") || 0) - (Date.parse(x.start_utc ?? "") || 0));
  const fights = ordered.map((b): MmaFight => {
    const done = b.status === "completed" || !!b.winner;
    return {
      id: String(b.id),
      card: b === main || b.title_text ? "main" : "prelims",
      weight: divisionLabel(b.division),
      title: b.title_text ?? null,
      status: done ? "done" : "pre",
      fighters: [side(b.a), side(b.b)],
      winner: b.winner === "a" ? 0 : b.winner === "b" ? 1 : null,
      method: done ? boxingMethod(b) : null,
      round: done ? (b.round ?? null) : null,
      time: done ? (b.time ?? null) : null,
    };
  });
  const finished = fights.filter((f) => f.status === "done").length;
  const status: MmaStatus =
    fights.length && finished === fights.length
      ? "done"
      : finished
        ? Date.now() > date + DAY_MS
          ? "done"
          : "live"
        : statusByTime(date - 4 * HOUR, date + 6 * HOUR);
  return {
    id: `box-${e.id}`,
    promo: "boxing",
    name: `Boks · ${(e.city ?? e.venue ?? e.date).replace(/^\p{Ll}/u, (c) => c.toUpperCase())}`,
    headline: main ? `${main.a.name} vs ${main.b.name}` : null,
    date,
    status,
    location: [e.venue, e.city].filter(Boolean).join(", ") || null,
    url: e.url,
    stream: e.broadcasts.find((b) => b.url)?.url ?? null,
    fights,
  };
}

const summaryOf = ({ id, promo, name, headline, date, status }: MmaEvent): MmaEventSummary => ({
  id,
  promo,
  name,
  headline,
  date,
  status,
});

/** Kuzatiladigan boks turnirlari: kelgusi 30 kun va so'nggi 14 kun. */
async function boxingSummaries(): Promise<MmaEventSummary[]> {
  const [schedule, results] = await Promise.all([boxingSchedule(), boxingResults()]);
  const countries = await boxerCountries([...(schedule ?? []), { bouts: results ?? [] }].flatMap((e) => e.bouts.flatMap(boutBoxers)));
  const upcoming = (schedule ?? []).filter((e) => boxingNotable(e, countries));
  // So'nggi natijalar: turnir ma'lumoti (shahar, translyatsiya) uchun uning sahifasi so'raladi.
  const seen = new Set(upcoming.map((e) => e.id));
  const byEvent = new Map<number, BbBout[]>();
  for (const b of results ?? []) {
    if (b.event_id && !seen.has(b.event_id)) byEvent.set(b.event_id, [...(byEvent.get(b.event_id) ?? []), b]);
  }
  const recent = await Promise.all(
    [...byEvent]
      .filter(([, bouts]) => boxingNotable({ bouts, broadcasts: [] }, countries))
      .map(([id, bouts]) => {
        const recentDay = Date.now() - Date.parse(bouts[0].date) < BOXING_RESULTS_MS;
        return boxingEventDetail(id, recentDay ? 30 * MINUTE : DAY_MS);
      }),
  );
  return [...upcoming, ...recent.filter((e): e is BbEvent => !!e)].map((e) => summaryOf(boxingEventOf(e, countries)));
}

async function boxingEvent(id: number): Promise<MmaEvent | null> {
  const fromSchedule = (await boxingSchedule())?.find((e) => e.id === id);
  const date = fromSchedule ? boxingDate(fromSchedule) : null;
  const left = date === null ? -Infinity : date - Date.now();
  // Uzoqdagi turnir kam o'zgaradi; bugungi va yaqinda tugagani — tez-tez.
  const ttl = left > DAY_MS ? 3 * HOUR : -left < BOXING_RESULTS_MS ? 10 * MINUTE : DAY_MS;
  const e = (await boxingEventDetail(id, ttl)) ?? fromSchedule;
  if (!e) return null;
  return boxingEventOf(e, await boxerCountries(e.bouts.flatMap(boutBoxers)));
}

/** Rejalashtiruvchi uchun: jadval va natijalardagi yangi bokschilar davlatini asta-sekin to'ldiradi. */
async function boxingBackfill() {
  const [schedule, results] = await Promise.all([boxingSchedule(), boxingResults()]);
  const ids = [...(schedule ?? []).flatMap((e) => e.bouts), ...(results ?? [])].flatMap(boutBoxers);
  await backfillBoxers(ids, BOXER_LOOKUPS);
}

// ---- Umumiy -------------------------------------------------------------------

async function allEvents(): Promise<MmaEventSummary[]> {
  const [espn, octagon] = await Promise.all([
    Promise.all(ESPN_PROMOS.map(async (p) => ((await espnCalendar(p)) ?? []).map((c) => espnSummary(p, c)))),
    octagonList(),
  ]);
  // Boks manbasi ishlamasa ham MMA ro'yxati chiqadi.
  const boxing = await boxingSummaries().catch((err) => {
    console.warn("Boks:", err);
    return [];
  });
  return [...espn.flat(), ...octagon.map(octagonSummary), ...boxing].filter((e) => Number.isFinite(e.date));
}

/** Kelgusi (va hozir ketayotgan) hamda so'nggi turnirlar. */
export async function mmaSchedule(): Promise<{ upcoming: MmaEventSummary[]; recent: MmaEventSummary[] }> {
  const events = await allEvents();
  return {
    upcoming: events.filter((e) => e.status !== "done").sort((a, b) => a.date - b.date),
    recent: events.filter((e) => e.status === "done").sort((a, b) => b.date - a.date),
  };
}

export const isMmaEventId = (id: string) => /^((ufc|pfl|box)-\d{1,12}|oct-[\w-]{1,50})$/.test(id);

export function mmaEvent(id: string): Promise<MmaEvent | null> {
  const [prefix, rest] = [id.slice(0, 3), id.slice(4)];
  if (prefix === "oct") return octagonEvent(rest);
  if (prefix === "box") return boxingEvent(Number(rest));
  const promo = ESPN_PROMOS.find((p) => p === prefix);
  return promo ? espnEvent(promo, rest) : Promise.resolve(null);
}

/** Foydalanuvchi shu liga xabarlarini oladimi. */
const promoOn = (user: typeof users.$inferSelect, promo: MmaPromo) =>
  ({ ufc: user.mmaUfc, pfl: user.mmaPfl, octagon: user.mmaOctagon, boxing: user.mmaBoxing })[promo];

/** Turnir xabarlar uchun kuzatiladigan oraliqdami. */
function inWindow(e: MmaEventSummary, now: number) {
  if (e.promo === "octagon") return now > e.date - 2 * HOUR && now < e.date + OCTAGON_RESULTS_MS;
  if (e.promo === "boxing") return now > e.date - 2 * HOUR && now < e.date + BOXING_RESULTS_MS;
  return now > e.date - PRELIMS_MS - 2 * HOUR && now < e.date + 12 * HOUR;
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
  // Birinchi ishga tushganda (va yangi liga qo'shilganda — uning birinchi tekshiruvida) tugagan janglar
  // va turnirlar yuborilmaydi, faqat belgilanadi.
  const silentAll = await claim("init");
  const fresh = new Set<MmaPromo>();
  for (const p of [...ESPN_PROMOS, "octagon", "boxing"] as const) if (await claim(`init:${p}`)) fresh.add(p);
  // Boks: o'zbek bokschilarini aniqlash uchun yangi bokschilar davlati (bir oz-bir ozdan).
  await boxingBackfill().catch((err) => console.warn("Boks (bokschilar):", err));

  const now = Date.now();
  const active = (await allEvents()).filter((e) => inWindow(e, now));

  const notices: Notice[] = [];
  for (const summary of active) {
    const event = await mmaEvent(summary.id);
    if (!event) continue;
    const silent = silentAll || fresh.has(event.promo);
    if (now >= event.date - HOUR && now < event.date && (await claim(`soon:${event.id}`))) {
      notices.push({ type: "soon", event });
    }
    // Har bir tugagan jang: UFC, PFL — asosiy kard va o'zbek jangchilari (ESPN jonli yangilaydi);
    // boks — o'zbek bokschilari (natija tasdiqlanishi bilan). Octagon natijalari kechikib, birdaniga keladi.
    if (event.promo !== "octagon") {
      for (const fight of event.fights) {
        if (fight.status !== "done") continue;
        const key = `${event.id}:${fight.id}`;
        // Usul ESPN'ga biroz kechikib tushadi — bir tekshiruv kutiladi.
        if (!fight.method && (await claim(`wait:${key}`))) continue;
        const wanted = hasUzbek(fight) || (event.promo !== "boxing" && fight.card === "main");
        if ((await claim(`fight:${key}`)) && !silent && wanted) notices.push({ type: "fight", event, fight });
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
      if (!promoOn(user, n.event.promo)) continue;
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
