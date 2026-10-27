import { and, asc, desc, eq, gt, inArray, notInArray } from "drizzle-orm";
import { escapeHtml, sendMovie, type InlineKeyboard } from "./bot";
import { db, ensureSchema, kv, movies, users, type Movie, type User } from "./db";
import { formatDay } from "./format";
import type { MovieItem } from "./types";
import { ownerTelegramId } from "./users";

const MINUTE = 60_000;
const SYNC_MS = 10 * MINUTE;
// Bundan eski kinolar yuborilmaydi (masalan server o'chiq bo'lgan bo'lsa).
const MAX_AGE_MS = 24 * 60 * MINUTE;
// Shu muddatda boshqa saytda chiqqan o'sha kino qayta yuborilmaydi.
const DUPLICATE_MS = 7 * 24 * 60 * MINUTE;
// asilmedia va uzfilms lentalari 7–20 MB (minglab kino) — faqat boshi o'qiladi, yangilari tepada.
const MAX_BYTES = 400_000;

type Kind = Movie["kind"];

// O'zbek tilidagi tarjima kino saytlari (DataLife Engine RSS).
const SITES = [
  { url: "https://asilmedia.org/rss.xml", source: "asilmedia.org" },
  { url: "https://uzmovi.net/rss.xml", source: "uzmovi.net" },
  { url: "http://uzfilms.tv/rss.xml", source: "uzfilms.tv" },
  { url: "https://kinoxit.net/rss.xml", source: "kinoxit.net" },
];

type FeedItem = {
  id: string;
  rawTitle: string;
  link: string;
  publishedAt: Date;
  categories: string[];
  poster: string | null;
  summary: string | null;
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** CDATA, HTML teglari va belgilar (&amp; &#039; …) olib tashlangan oddiy matn. */
function plain(raw: string) {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) => {
      if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? m;
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    })
    .replace(/\s+/g, " ")
    .trim();
}

const cdata = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");

// Turli apostroflar (‘ ’ ʻ ʼ `) — bitta '.
const apostrophes = (s: string) => s.replace(/[‘’ʻʼ`]/g, "'");

const isCyrillic = (s: string) => (s.match(/[Ѐ-ӿ]/g) ?? []).length > s.length / 3;

/** Tavsif: birinchi ma'noli o'zbekcha paragraf (sarlavha takrori va ruscha tarjima tashlab ketiladi). */
function pickSummary(html: string, title: string) {
  const head = apostrophes(title).slice(0, 30);
  for (const part of html.split(/<\/p>|<br\s*\/?>|<\/div>/i)) {
    const text = plain(part);
    if (text.length < 40 || apostrophes(text).startsWith(head) || isCyrillic(text)) continue;
    if (text.length <= 350) return text;
    return text.slice(0, 350).replace(/\s+\S*$/, "") + "…";
  }
  return null;
}

function parseFeed(xml: string): FeedItem[] {
  const items = new Map<string, FeedItem>();
  for (const [, body] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/g)) {
    const tag = (name: string) => body.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`))?.[1];
    const link = plain(tag("link") ?? "");
    const rawTitle = plain(tag("title") ?? "");
    if (!link || !rawTitle) continue;
    const id = plain(tag("guid") ?? "") || link;
    // asilmedia lentasida har bir kino ikki marta keladi ([shortrss] va [fullrss]).
    if (items.has(id)) continue;
    const date = new Date(plain(tag("pubDate") ?? ""));
    const html = [tag("description"), tag("turbo:content"), tag("content:encoded")].map((s) => cdata(s ?? "")).join("</p>");
    const poster =
      body.match(/<(?:enclosure|media:content)\b[^>]*\burl="([^"]+)"/)?.[1] ?? html.match(/<img\b[^>]*\bsrc="([^"]+)"/)?.[1];
    items.set(id, {
      id,
      rawTitle,
      link,
      publishedAt: Number.isNaN(date.getTime()) ? new Date() : date,
      categories: [...body.matchAll(/<category\b[^>]*>([\s\S]*?)<\/category>/g)].map(([, c]) => plain(c)),
      poster: poster ? plain(poster) : null,
      summary: pickSummary(html, rawTitle),
    });
  }
  return [...items.values()];
}

/** Lentaning faqat birinchi MAX_BYTES qismini yuklaydi (oxirgi chala <item> parseFeed'da tashlanadi). */
async function fetchHead(url: string) {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (football-bot)" },
    signal: AbortSignal.timeout(30_000),
    cache: "no-store",
  });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (text.length < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  await reader.cancel().catch(() => {});
  return text;
}

// ---- Sarlavhani tozalash -------------------------------------------------------

const COUNTRY =
  "turk|turkiya|hind|hindiston|koreya|korea|janubiy koreya|rus|rossiya|sssr|amerika|aqsh|yapon|yaponiya|xitoy|fransiya|fransuz|" +
  "ispan|ispaniya|italiya|ingliz|angliya|irlandiya|germaniya|nemis|kanada|avstraliya|meksika|braziliya|tailand|eron|qozoq|" +
  "qozog'iston|o'zbek|norvegiya|gongkong|buyuk britaniya|retro";
const GENRE = "hujjatli|drama|komediya|jangari|boevik|triller|qo'rqinchli|ujas|fantastika|melodrama|tarixiy|harbiy|kriminal|detektiv|sarguzasht|animatsion|multfilm";
const TYPE = "kino|kinosi|film|filmi|serial|seriali|seriyali|dorama|doramasi|multfilm|multfilmi|multserial|anime";

// Sarlavhada shulardan biri uchragan joydan keyingi hamma narsa — reklama so'zlari.
const STOP = new RegExp(
  [
    `\\s\\(?(?:(?:${COUNTRY}|${GENRE}),?\\s+){0,3}(?:${TYPE})(?=\\s|$|[,.!)])`,
    "\\s\\(?(?:19|20)\\d{2}\\)?(?=\\s|$|[,.!])",
    "\\s\\d+(?:\\s*-\\s*\\d+)+\\s*-?\\s*qism",
    "\\sbarcha\\s+qism",
    "\\s(?:premyera|premera|uzbek|o'zbek|o'zbekcha|tarjima|full\\s*hd|hd|skachat|onlayn|online|tas-ix)(?=\\s|$|[,.!])",
  ].join("|"),
  "i",
);

/** "Mangust / Aybsiz qochoq 2026 premyera kino uzbek o'zbek tilida onlayn ko'rish" → "Mangust / Aybsiz qochoq". */
export function cleanTitle(raw: string) {
  const text = apostrophes(raw).replace(/\s+/g, " ").trim();
  const cut = text.search(STOP);
  const title = (cut > 0 ? text.slice(0, cut) : text)
    .replace(/[\s,.:;/|-]+$/, "")
    .split(" / ")
    // Ruscha nomi ("Mangust / Aybsiz qochoq / Мангуст") kerak emas.
    .filter((part, i) => i === 0 || !isCyrillic(part))
    .join(" / ")
    .trim();
  return title.length >= 2 ? title : text;
}

function detectYear(raw: string) {
  const year = raw.match(/(?<!\d)(19[2-9]\d|20\d{2})(?!\d)/)?.[1];
  return year ? Number(year) : null;
}

function detectKind(raw: string, categories: string[]): Kind | "trailer" {
  const text = `${categories.join(" ")} ${raw}`.toLowerCase();
  if (/treyler|tez kunda/.test(text)) return "trailer";
  // "De Goll. 1-qism" — film; "Barcha qismlar", "1-2-3-…-13 Qism", "2-fasl" — serial.
  if (/serial|dorama|barcha qism|\d\s*-\s*\d+[\s-]*qism|fasl/.test(text)) return "serial";
  if (/multfilm|mult\b|anime/.test(text)) return "cartoon";
  return "film";
}

/** Saytlararo bir xil kinoni aniqlash: birinchi nomi, faqat harf va raqamlar. */
function movieKey(title: string) {
  return title.split(" / ")[0].toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

// ---- Yangilash va yuborish -----------------------------------------------------

async function syncSite(site: (typeof SITES)[number]) {
  const items = parseFeed(await fetchHead(site.url));
  if (!items.length) return;
  const known = new Set(
    (await db.select({ id: movies.id }).from(movies).where(inArray(movies.id, items.map((i) => i.id)))).map((r) => r.id),
  );
  // Birinchi marta — lentadagi eski kinolar yuborilmaydi, faqat eslab qolinadi.
  const first = !(await db.query.movies.findFirst({ where: eq(movies.source, site.source) }));
  for (const item of items) {
    if (known.has(item.id)) continue;
    const kind = detectKind(item.rawTitle, item.categories);
    if (kind === "trailer") continue;
    const title = cleanTitle(item.rawTitle);
    const old = first || Date.now() - item.publishedAt.getTime() > MAX_AGE_MS;
    await db
      .insert(movies)
      .values({
        id: item.id,
        source: site.source,
        kind,
        title,
        key: movieKey(title),
        year: detectYear(item.rawTitle),
        summary: item.summary,
        poster: item.poster,
        link: item.link,
        publishedAt: item.publishedAt,
        sent: old,
      })
      .onConflictDoNothing();
  }
}

const KIND_LABEL: Record<Kind, string> = { film: "🎬 Yangi kino", serial: "📺 Yangi serial", cartoon: "🧸 Yangi multfilm" };

function movieText(m: Movie, sources: Movie[]) {
  const head = `<b>${KIND_LABEL[m.kind]}</b>`;
  const title = `<b>${escapeHtml(m.title)}</b>${m.year ? ` (${m.year})` : ""}`;
  const sites = `🔗 ${sources.map((s) => `<a href="${escapeHtml(s.link)}">${s.source}</a>`).join(" · ")}`;
  return [head, title, m.summary ? `\n${escapeHtml(m.summary)}` : "", `\n${sites}`].filter(Boolean).join("\n");
}

function movieKeyboard(sources: Movie[]): InlineKeyboard {
  return sources.map((s) => [{ text: `▶️ Koʻrish · ${s.source}`, url: s.link }]);
}

const wantsMovie = (user: User, m: Pick<Movie, "kind">) => (m.kind === "serial" ? user.movieSerials : user.movieFilms);

/** /kino buyrug'i uchun: so'nggi kinolar (saytlararo takrorlarsiz, yangilari birinchi). */
export async function latestMovies(user: User, limit = 12) {
  await ensureSchema();
  const kinds = (["film", "cartoon", "serial"] as const).filter((k) => wantsMovie(user, { kind: k }));
  if (!kinds.length) return [];
  const rows = await db
    .select()
    .from(movies)
    .where(inArray(movies.kind, [...kinds]))
    .orderBy(desc(movies.publishedAt))
    .limit(limit * 3);
  const seen = new Set<string>();
  return rows.filter((m) => !seen.has(m.key) && seen.add(m.key)).slice(0, limit);
}

/** Mini App uchun: so'nggi kinolar, bir xil kino saytlari bitta kartochkada (yangilari birinchi). */
export async function movieFeed(limit = 60): Promise<MovieItem[]> {
  await ensureSchema();
  const rows = await db.select().from(movies).orderBy(desc(movies.publishedAt)).limit(limit * 3);
  const byKey = new Map<string, Movie[]>();
  for (const m of rows) byKey.set(m.key, [...(byKey.get(m.key) ?? []), m]);
  return [...byKey.values()].slice(0, limit).map((group) => {
    const main = group.find((m) => m.poster && m.summary) ?? group.find((m) => m.poster) ?? group[0];
    return {
      key: main.key,
      title: main.title,
      year: main.year ?? group.find((m) => m.year)?.year ?? null,
      kind: main.kind,
      summary: main.summary ?? group.find((m) => m.summary)?.summary ?? null,
      poster: main.poster,
      publishedAt: group[group.length - 1].publishedAt.toISOString(),
      sources: group.map((m) => ({ source: m.source, link: m.link })),
    };
  });
}

/** /kino ro'yxati: har bir kino — havolali nom, sayt va sana. */
export function movieListText(list: Movie[]) {
  const head = "🎬 <b>Soʻnggi tarjima kinolar</b>";
  if (!list.length) {
    return `${head}\n\nHali kino yoʻq. Saytlar 10 daqiqada bir tekshiriladi — yangisi chiqishi bilan shu yerga keladi.`;
  }
  const lines = list.map(
    (m) =>
      `${m.kind === "serial" ? "📺" : m.kind === "cartoon" ? "🧸" : "🎬"} <a href="${escapeHtml(m.link)}">${escapeHtml(m.title)}</a>` +
      `${m.year ? ` (${m.year})` : ""} · ${m.source} · ${formatDay(m.publishedAt)}`,
  );
  return [head, "", lines.join("\n\n"), "", `Saytlar: ${SITES.map((s) => s.source).join(", ")}`].join("\n");
}

/** Rejalashtiruvchi har daqiqada chaqiradi: 10 daqiqada bir saytlarni tekshiradi, yangi kinolarni yuboradi. */
export async function runMovies(): Promise<number> {
  await ensureSchema();
  const last = Number((await db.query.kv.findFirst({ where: eq(kv.key, "moviesLastSync") }))?.value ?? 0);
  if (Date.now() - last < SYNC_MS) return 0;
  const value = String(Date.now());
  await db.insert(kv).values({ key: "moviesLastSync", value }).onConflictDoUpdate({ target: kv.key, set: { value } });

  await Promise.all(
    SITES.map((site) =>
      syncSite(site).catch((err) => console.warn(`Kinolar (${site.source}):`, err)),
    ),
  );

  const pending = await db.select().from(movies).where(eq(movies.sent, false)).orderBy(asc(movies.publishedAt)).limit(30);
  if (!pending.length) return 0;
  console.log(`🎬 Kinolar: ${pending.length} ta yangi — yuborilmoqda`);
  const owner = ownerTelegramId();
  const list = await db
    .select()
    .from(users)
    .where(and(eq(users.blocked, false), owner ? eq(users.telegramId, owner) : undefined));

  let sent = 0;
  const done = new Set<string>();
  for (const m of pending) {
    if (done.has(m.key)) continue;
    done.add(m.key);
    // Bir xil kino bir nechta saytda — bitta xabar, har bir sayt uchun tugma.
    const group = pending.filter((p) => p.key === m.key);
    // Bir necha jarayon ishlasa ham bir marta.
    const claimed = await db
      .update(movies)
      .set({ sent: true })
      .where(and(inArray(movies.id, group.map((g) => g.id)), eq(movies.sent, false)))
      .returning({ id: movies.id });
    if (!claimed.length) continue;
    // Shu kino yaqinda boshqa saytdan yuborilgan bo'lsa — takrorlanmaydi (/kino'da ko'rinadi).
    const recent = await db.query.movies.findFirst({
      where: and(
        eq(movies.key, m.key),
        eq(movies.sent, true),
        gt(movies.publishedAt, new Date(m.publishedAt.getTime() - DUPLICATE_MS)),
        notInArray(movies.id, group.map((g) => g.id)),
      ),
    });
    if (recent) continue;

    const sources = group.filter((g) => claimed.some((c) => c.id === g.id));
    const main = sources.find((s) => s.poster && s.summary) ?? sources.find((s) => s.poster) ?? sources[0];
    const text = movieText({ ...main, summary: main.summary ?? sources.find((s) => s.summary)?.summary ?? null }, sources);
    for (const user of list) {
      if (user.blocked || !wantsMovie(user, m)) continue;
      const result = await sendMovie(user.telegramId, text, main.poster, main.link, movieKeyboard(sources));
      if (result === "ok") sent++;
      if (result === "blocked") {
        user.blocked = true;
        await db.update(users).set({ blocked: true }).where(eq(users.id, user.id));
      }
      // Telegram cheklovi: sekundiga ~30 xabar.
      await new Promise((r) => setTimeout(r, 40));
    }
  }
  return sent;
}
