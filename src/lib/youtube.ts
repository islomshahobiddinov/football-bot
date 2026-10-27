import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { escapeHtml, sendMovie } from "./bot";
import { db, ensureSchema, kv, users, youtubeChannels, youtubeVideos, type YoutubeVideo } from "./db";
import { HttpError } from "./server";
import type { YoutubeChannelItem } from "./types";
import { ownerTelegramId } from "./users";

const MINUTE = 60_000;
const SYNC_MS = 10 * MINUTE;
// Bundan eski videolar yuborilmaydi (masalan server o'chiq bo'lgan bo'lsa).
const MAX_AGE_MS = 24 * 60 * MINUTE;
const MAX_CHANNELS = 50;

// EU'dagi serverlarda YouTube rozilik (consent) sahifasini ko'rsatmasligi uchun.
const HEADERS = { "User-Agent": "Mozilla/5.0 (football-bot)", "Accept-Language": "en", Cookie: "SOCS=CAI" };

const CHANNEL_ID = /UC[\w-]{22}/;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const decode = (s: string) =>
  s.replace(/&(#\d+|\w+);/g, (m, e: string) => (e[0] === "#" ? String.fromCodePoint(Number(e.slice(1))) : (ENTITIES[e] ?? m)));

async function fetchText(url: string) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(20_000), cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

type FeedEntry = { id: string; title: string; link: string; thumbnail: string | null; short: boolean; publishedAt: Date };

function parseFeed(xml: string) {
  const title = decode(xml.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "").trim();
  const entries: FeedEntry[] = [];
  for (const [, body] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const id = body.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1];
    if (!id) continue;
    const link = body.match(/<link rel="alternate" href="([^"]+)"/)?.[1] ?? `https://www.youtube.com/watch?v=${id}`;
    const date = new Date(body.match(/<published>([^<]+)<\/published>/)?.[1] ?? "");
    entries.push({
      id,
      title: decode(body.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "").trim() || id,
      link,
      thumbnail: body.match(/<media:thumbnail url="([^"]+)"/)?.[1] ?? null,
      short: link.includes("/shorts/"),
      publishedAt: Number.isNaN(date.getTime()) ? new Date() : date,
    });
  }
  return { title, entries };
}

const feedUrl = (channelId: string) => `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;

/** "@handle", "youtube.com/@handle", "/channel/UC…", video havolasi yoki "UC…" — kanal id. */
async function resolveChannelId(input: string) {
  const text = input.trim();
  const direct = text.match(CHANNEL_ID)?.[0];
  if (direct) return direct;
  let url: URL;
  try {
    url = new URL(
      /^https?:\/\//i.test(text)
        ? text
        : /^(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(text)
          ? `https://${text}`
          : `https://www.youtube.com/${text.startsWith("@") ? text : `@${text}`}`,
    );
  } catch {
    throw new HttpError(400, "Havola notoʻgʻri");
  }
  if (!/(^|\.)(youtube\.com|youtu\.be)$/i.test(url.hostname)) throw new HttpError(400, "Bu YouTube havolasi emas");
  // youtu.be/ID, m.youtube.com, youtube.com — hammasi www.youtube.com orqali.
  if (/youtu\.be$/i.test(url.hostname)) url = new URL(`https://www.youtube.com/watch?v=${url.pathname.slice(1)}`);
  url.hostname = "www.youtube.com";
  const html = await fetchText(url.href).catch(() => {
    throw new HttpError(404, "Kanal topilmadi");
  });
  // Kanal sahifasi — canonical havola; video sahifasi — videoDetails.channelId.
  const id =
    html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/)?.[1] ??
    html.match(/"(?:externalId|channelId)":"(UC[\w-]{22})"/)?.[1];
  if (!id) throw new HttpError(404, "Kanal topilmadi");
  return id;
}

/** Kanal avatari (bo'lmasa — null). */
async function channelAvatar(channelId: string) {
  const html = await fetchText(`https://www.youtube.com/channel/${channelId}`).catch(() => "");
  return html.match(/<meta property="og:image" content="([^"]+)"/)?.[1] ?? null;
}

export async function listChannels(): Promise<YoutubeChannelItem[]> {
  await ensureSchema();
  return db
    .select({ id: youtubeChannels.id, title: youtubeChannels.title, avatar: youtubeChannels.avatar })
    .from(youtubeChannels)
    .orderBy(desc(youtubeChannels.createdAt));
}

/** Kanalni qo'shadi; hozirgi videolari eslab qolinadi (yuborilmaydi) — faqat yangilari keladi. */
export async function addChannel(input: string) {
  await ensureSchema();
  if (!input.trim()) throw new HttpError(400, "Kanal havolasini kiriting");
  const id = await resolveChannelId(input);
  if (await db.query.youtubeChannels.findFirst({ where: eq(youtubeChannels.id, id) })) {
    throw new HttpError(409, "Bu kanal allaqachon qoʻshilgan");
  }
  if ((await db.select({ id: youtubeChannels.id }).from(youtubeChannels)).length >= MAX_CHANNELS) {
    throw new HttpError(400, `Koʻpi bilan ${MAX_CHANNELS} ta kanal`);
  }
  const [xml, avatar] = await Promise.all([fetchText(feedUrl(id)).catch(() => null), channelAvatar(id)]);
  if (!xml) throw new HttpError(404, "Kanal topilmadi");
  const feed = parseFeed(xml);
  await db
    .insert(youtubeChannels)
    .values({ id, title: feed.title || id, avatar })
    .onConflictDoNothing();
  await saveEntries(id, feed.entries, true);
}

export async function removeChannel(id: string) {
  await ensureSchema();
  await db.delete(youtubeVideos).where(eq(youtubeVideos.channelId, id));
  await db.delete(youtubeChannels).where(eq(youtubeChannels.id, id));
}

async function saveEntries(channelId: string, entries: FeedEntry[], old: boolean) {
  if (!entries.length) return;
  const known = new Set(
    (
      await db
        .select({ id: youtubeVideos.id })
        .from(youtubeVideos)
        .where(inArray(youtubeVideos.id, entries.map((e) => e.id)))
    ).map((r) => r.id),
  );
  for (const e of entries) {
    if (known.has(e.id)) continue;
    await db
      .insert(youtubeVideos)
      .values({ ...e, channelId, sent: old || Date.now() - e.publishedAt.getTime() > MAX_AGE_MS })
      .onConflictDoNothing();
  }
}

function videoText(v: YoutubeVideo, channel: string) {
  return [
    `<b>${v.short ? "📱 Yangi Shorts" : "▶️ Yangi video"}</b> · ${escapeHtml(channel)}`,
    "",
    `<b>${escapeHtml(v.title)}</b>`,
  ].join("\n");
}

/** Rejalashtiruvchi har daqiqada chaqiradi: 10 daqiqada bir kanallarni tekshiradi, yangi videolarni yuboradi. */
export async function runYoutube(): Promise<number> {
  await ensureSchema();
  const last = Number((await db.query.kv.findFirst({ where: eq(kv.key, "youtubeLastSync") }))?.value ?? 0);
  if (Date.now() - last < SYNC_MS) return 0;
  const value = String(Date.now());
  await db.insert(kv).values({ key: "youtubeLastSync", value }).onConflictDoUpdate({ target: kv.key, set: { value } });

  const channels = await db.select().from(youtubeChannels);
  if (!channels.length) return 0;
  await Promise.all(
    channels.map(async (c) => {
      try {
        await saveEntries(c.id, parseFeed(await fetchText(feedUrl(c.id))).entries, false);
      } catch (err) {
        console.warn(`YouTube (${c.title}):`, err);
      }
    }),
  );

  const pending = await db
    .select()
    .from(youtubeVideos)
    .where(eq(youtubeVideos.sent, false))
    .orderBy(asc(youtubeVideos.publishedAt))
    .limit(30);
  if (!pending.length) return 0;
  console.log(`▶️ YouTube: ${pending.length} ta yangi video — yuborilmoqda`);
  const owner = ownerTelegramId();
  const list = await db
    .select()
    .from(users)
    .where(and(eq(users.blocked, false), owner ? eq(users.telegramId, owner) : undefined));
  const titles = new Map(channels.map((c) => [c.id, c.title]));

  let sent = 0;
  for (const v of pending) {
    // Bir necha jarayon ishlasa ham bir marta.
    const claimed = await db
      .update(youtubeVideos)
      .set({ sent: true })
      .where(and(eq(youtubeVideos.id, v.id), eq(youtubeVideos.sent, false)))
      .returning({ id: youtubeVideos.id });
    if (!claimed.length) continue;
    const text = videoText(v, titles.get(v.channelId) ?? "YouTube");
    for (const user of list) {
      if (user.blocked || (v.short && !user.youtubeShorts)) continue;
      const result = await sendMovie(user.telegramId, text, v.thumbnail, v.link, [[{ text: "▶️ Koʻrish", url: v.link }]]);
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
