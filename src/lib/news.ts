import { and, asc, desc, eq, inArray, like } from "drizzle-orm";
import { escapeHtml, sendNews } from "./bot";
import { csTeams, db, ensureSchema, kv, news, users, type News, type User } from "./db";
import { formatDay, formatTime } from "./format";
import { cyrillicToLatin } from "./translit";
import { ownerTelegramId } from "./users";

const MINUTE = 60_000;
const SYNC_MS = 5 * MINUTE;
// Bundan eski yangiliklar yuborilmaydi (masalan server o'chiq bo'lgan bo'lsa).
const MAX_AGE_MS = 6 * 60 * MINUTE;

type Kind = News["kind"];

// lang: "uz" — o'zbekcha kirill (lotinga o'giriladi), "en" — Google Translate orqali o'zbekchaga.
const FEEDS: { kind: Kind; url: string; source: string; lang: "uz" | "en"; category?: string }[] = [
  { kind: "football", url: "https://sports.uz/rss", source: "sports.uz", lang: "uz", category: "Футбол" },
  { kind: "cs", url: "https://www.dust2.us/rss", source: "dust2.us", lang: "en" },
  { kind: "chess", url: "https://sports.uz/rss", source: "sports.uz", lang: "uz", category: "Шахмат" },
  { kind: "chess", url: "https://www.chess.com/rss/news", source: "chess.com", lang: "en" },
];

type RssItem = { id: string; title: string; summary: string; link: string; publishedAt: Date; categories: string[] };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** CDATA, HTML teglari va belgilar (&amp; &#39; …) olib tashlangan oddiy matn. */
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

function parseRss(xml: string): RssItem[] {
  const items: RssItem[] = [];
  for (const [, body] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/g)) {
    const tag = (name: string) => body.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`))?.[1];
    const link = plain(tag("link") ?? "");
    const title = plain(tag("title") ?? "");
    if (!link || !title) continue;
    const date = new Date(plain(tag("pubDate") ?? ""));
    items.push({
      id: plain(tag("guid") ?? "") || link,
      title,
      summary: plain(tag("description") ?? ""),
      link,
      publishedAt: Number.isNaN(date.getTime()) ? new Date() : date,
      categories: [...body.matchAll(/<category\b[^>]*>([\s\S]*?)<\/category>/g)].map(([, c]) => plain(c)),
    });
  }
  return items;
}

async function fetchText(url: string) {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (football-bot)" },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

// ---- Tarjima (Google Translate, norasmiy bepul endpoint) -----------------------

// Tarjima qilinmasligi kerak bo'lgan nomlar ("Liquid" → "Suyuqlik", "Eternal Fire" → "Abadiy olov"
// bo'lib ketmasligi uchun). Bazadagi CS2 jamoalari ham qo'shiladi.
const KEEP = [
  "Mirage", "Inferno", "Nuke", "Ancient", "Anubis", "Dust2", "Dust 2", "Vertigo", "Overpass", "Train", "Cache",
  "Natus Vincere", "Team Spirit", "Spirit", "Team Vitality", "Vitality", "Team Liquid", "Liquid", "Eternal Fire",
  "The MongolZ", "Falcons", "Heroic", "Astralis", "Complexity", "Aurora", "Imperial", "Legacy", "Wildcard",
  "Passion UA", "BetBoom", "Lynn Vision", "Rare Atom", "Monte", "GamerLegion", "Cloud9", "FlyQuest", "Virtus.pro",
  "paiN", "FURIA", "MIBR", "Fnatic", "fnatic", "ENCE", "SAW", "BIG", "NRG", "M80", "OG", "G2", "FaZe", "MOUZ", "NAVI",
  // Shaxmatchilar ("Giri", "So", "Ding" kabi ismlar tarjima qilinib ketmasligi uchun).
  "Abdusattorov", "Sindarov", "Yakubboev", "Vokhidov", "Vakhidov", "Nodirbek", "Javokhir", "Carlsen", "Gukesh",
  "Praggnanandhaa", "Erigaisi", "Arjun", "Caruana", "Nakamura", "Firouzja", "Giri", "Anish Giri", "Wesley So",
  "Ding Liren", "Nepomniachtchi", "Aronian", "Keymer", "Niemann", "Rapport", "Duda", "Mamedyarov", "Vachier-Lagrave",
  "Hou Yifan", "Ju Wenjun", "Lei Tingjie", "Goryachkina", "Humpy", "Wei Yi", "Esipenko", "Tata Steel", "Grand Chess Tour",
];

async function keepNames() {
  const rows = await db.select({ name: csTeams.name }).from(csTeams);
  const all = new Set([...KEEP, ...rows.map((r) => r.name).filter((n) => n.length >= 3)]);
  // Uzunlari birinchi: "Team Spirit" — "Spirit"dan oldin.
  return [...all].sort((a, b) => b.length - a.length);
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Nomlarni X1X ko'rinishidagi belgilarga almashtiradi (tarjimadan buzilmay o'tadi). */
function protect(text: string, names: string[]) {
  const kept: string[] = [];
  let out = text;
  for (const name of names) {
    if (!out.includes(name)) continue;
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(name)}(?![\\p{L}\\p{N}])`, "gu"), () => {
      kept.push(name);
      return `X${kept.length}X`;
    });
  }
  return { text: out, restore: (s: string) => s.replace(/X(\d+)X/g, (m, n) => kept[Number(n) - 1] ?? m) };
}

async function translate(text: string, names: string[]): Promise<string | null> {
  if (!text) return text;
  const { text: safe, restore } = protect(text, names);
  try {
    const query = new URLSearchParams({ client: "gtx", sl: "en", tl: "uz", dt: "t", q: safe });
    const res = await fetch(`https://translate.googleapis.com/translate_a/single?${query}`, {
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as [[string, string][]];
    return restore(data[0].map((s) => s[0]).join("").trim());
  } catch (err) {
    console.warn("Tarjima xatosi:", err);
    return null;
  }
}

// ---- Yangilash va yuborish -----------------------------------------------------

async function syncFeed(
  feed: (typeof FEEDS)[number],
  names: () => Promise<string[]>,
  xml: (url: string) => Promise<string>,
) {
  const items = parseRss(await xml(feed.url)).filter((i) => !feed.category || i.categories.includes(feed.category));
  if (!items.length) return;
  const known = new Set(
    (await db.select({ id: news.id }).from(news).where(inArray(news.id, items.map((i) => i.id)))).map((r) => r.id),
  );
  // Birinchi marta — lentadagi eski yangiliklar yuborilmaydi, faqat eslab qolinadi.
  const origin = new URL(feed.url).origin;
  const first = !(await db.query.news.findFirst({
    where: and(eq(news.kind, feed.kind), like(news.link, `${origin}%`)),
  }));
  for (const item of items) {
    if (known.has(item.id)) continue;
    const old = first || Date.now() - item.publishedAt.getTime() > MAX_AGE_MS;
    let title = item.title;
    let summary: string | null = item.summary && item.summary !== item.title ? item.summary : null;
    if (feed.lang === "uz") {
      title = cyrillicToLatin(title);
      summary = summary && cyrillicToLatin(summary);
    } else if (!old) {
      // Tarjima ishlamasa — asl (inglizcha) matn ketadi.
      const list = await names();
      title = (await translate(title, list)) ?? title;
      summary = summary && ((await translate(summary, list)) ?? summary);
    }
    await db
      .insert(news)
      .values({ id: item.id, kind: feed.kind, title, summary, link: item.link, publishedAt: item.publishedAt, sent: old })
      .onConflictDoNothing();
  }
}

const HEADS: Record<Kind, string> = { football: "⚽️ ", cs: "🎮 CS2 · ", chess: "♟ Shaxmat · " };

function newsText(n: News) {
  const host = new URL(n.link).hostname.replace(/^www\./, "");
  const feed = FEEDS.find((f) => f.kind === n.kind && f.source === host);
  const head = `<b>${HEADS[n.kind]}${escapeHtml(n.title)}</b>`;
  const link = `<a href="${escapeHtml(n.link)}">${host}</a>${feed?.lang === "en" ? " · inglizchadan tarjima" : ""}`;
  return [head, n.summary ? `\n${escapeHtml(n.summary)}` : "", `\n${link}`].filter(Boolean).join("\n");
}

const wantsNews = (user: User, n: News) =>
  n.kind === "football" ? user.newsFootball : n.kind === "cs" ? user.newsCs : user.newsChess;

/** /news buyrug'i uchun: foydalanuvchi yoqqan bo'limlarning oxirgi yangiliklari (yangilari birinchi). */
export async function latestNews(user: User, limit = 10) {
  await ensureSchema();
  const kinds = (["football", "cs", "chess"] as const).filter((k) =>
    wantsNews(user, { kind: k } as News),
  );
  if (!kinds.length) return [];
  return db.select().from(news).where(inArray(news.kind, [...kinds])).orderBy(desc(news.publishedAt)).limit(limit);
}

/** /news ro'yxati: har bir yangilik — havolali sarlavha va vaqt. */
export function newsListText(list: News[]) {
  const head = "📰 <b>Soʻnggi yangiliklar</b>";
  if (!list.length) {
    return `${head}\n\nHali yangilik yoʻq. Lentalar 5 daqiqada bir tekshiriladi — yangisi chiqishi bilan shu yerga keladi.`;
  }
  const lines = list.map(
    (n) =>
      `${HEADS[n.kind]}<a href="${escapeHtml(n.link)}">${escapeHtml(n.title)}</a> · ${formatDay(n.publishedAt)} ${formatTime(n.publishedAt)}`,
  );
  return [head, "", lines.join("\n\n")].join("\n");
}

/** Rejalashtiruvchi har daqiqada chaqiradi: 5 daqiqada bir lentalarni tekshiradi, yangilarini yuboradi. */
export async function runNews(): Promise<number> {
  await ensureSchema();
  const last = Number((await db.query.kv.findFirst({ where: eq(kv.key, "newsLastSync") }))?.value ?? 0);
  if (Date.now() - last < SYNC_MS) return 0;
  const value = String(Date.now());
  await db.insert(kv).values({ key: "newsLastSync", value }).onConflictDoUpdate({ target: kv.key, set: { value } });

  let names: Promise<string[]> | null = null;
  // Bir lenta (sports.uz) bir necha bo'lim uchun — bir marta yuklanadi.
  const xml = new Map<string, Promise<string>>();
  const load = (url: string) => {
    if (!xml.has(url)) xml.set(url, fetchText(url));
    return xml.get(url)!;
  };
  for (const feed of FEEDS) {
    try {
      await syncFeed(feed, () => (names ??= keepNames()), load);
    } catch (err) {
      console.warn(`Yangiliklar (${feed.source}, ${feed.kind}):`, err);
    }
  }

  const pending = await db.select().from(news).where(eq(news.sent, false)).orderBy(asc(news.publishedAt)).limit(30);
  if (!pending.length) return 0;
  console.log(`📰 Yangiliklar: ${pending.length} ta yangi — yuborilmoqda`);
  const owner = ownerTelegramId();
  const list = await db
    .select()
    .from(users)
    .where(and(eq(users.blocked, false), owner ? eq(users.telegramId, owner) : undefined));

  let sent = 0;
  for (const n of pending) {
    // Bir necha jarayon ishlasa ham bir marta.
    const [claimed] = await db
      .update(news)
      .set({ sent: true })
      .where(and(eq(news.id, n.id), eq(news.sent, false)))
      .returning({ id: news.id });
    if (!claimed) continue;
    for (const user of list) {
      if (user.blocked || !wantsNews(user, n)) continue;
      const result = await sendNews(user.telegramId, newsText(n), n.link);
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
