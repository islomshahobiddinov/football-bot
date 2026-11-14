import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { CsTier } from "../format";

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);

// Top-5 chempionat va Chempionlar ligasi (football-data.org kodlari); Yevropa ligasi,
// Konferensiyalar ligasi, AFC Chempionlar ligasi va Millatlar ligasi — ESPN'dan (lib/espn-football.ts).
export const LEAGUES = ["PL", "PD", "SA", "BL1", "FL1", "CL", "EL", "ECL", "ACL", "UNL"] as const;
export type League = (typeof LEAGUES)[number];
// Kubok turnirlari: jamoaning milliy chempionatini almashtirmaydi.
export const CUPS: readonly League[] = ["CL", "EL", "ECL", "ACL", "UNL"];

// Botdan foydalanuvchilar: har biri o'z ligalari va xabar sozlamalarini tanlaydi.
export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  telegramId: text("telegram_id").notNull().unique(),
  username: text("username"),
  fullName: text("full_name"),
  // Kuzatiladigan ligalar (standart — hammasi).
  leagues: text("leagues", { mode: "json" })
    .$type<League[]>()
    .notNull()
    .default(sql`'["PL","PD","SA","BL1","FL1","CL","EL","ECL","ACL","UNL"]'`),
  // Sevimli jamoalar (football-data.org team id).
  favorites: text("favorites", { mode: "json" }).$type<number[]>().notNull().default(sql`'[]'`),
  // Xabarlar: 1 soat oldin, boshlanganda, tugaganda.
  notifySoon: integer("notify_soon", { mode: "boolean" }).notNull().default(true),
  notifyStart: integer("notify_start", { mode: "boolean" }).notNull().default(true),
  notifyEnd: integer("notify_end", { mode: "boolean" }).notNull().default(true),
  // Xabarlar faqat sevimli jamoalar o'yinlari uchun.
  onlyFavorites: integer("only_favorites", { mode: "boolean" }).notNull().default(false),
  // CS2: kuzatiladigan turnir darajalari (bo'sh — CS2 o'chirilgan) va sevimli jamoalar (PandaScore id).
  csTiers: text("cs_tiers", { mode: "json" }).$type<CsTier[]>().notNull().default(sql`'["s","a"]'`),
  csFavorites: text("cs_favorites", { mode: "json" }).$type<number[]>().notNull().default(sql`'[]'`),
  // CS2: har bir xarita tugaganda natija.
  csNotifyMaps: integer("cs_notify_maps", { mode: "boolean" }).notNull().default(true),
  // CS2: xarita boshlanganda (2-xaritadan; 1-xarita — "O'yin boshlandi" xabarida).
  csNotifyMapStart: integer("cs_notify_map_start", { mode: "boolean" }).notNull().default(true),
  // Yangiliklar: futbol (sports.uz), CS2 (dust2.us, tarjima), shaxmat (sports.uz, chess.com).
  newsFootball: integer("news_football", { mode: "boolean" }).notNull().default(true),
  newsCs: integer("news_cs", { mode: "boolean" }).notNull().default(true),
  newsChess: integer("news_chess", { mode: "boolean" }).notNull().default(true),
  // Shaxmat (Lichess): tur natijalari va o'zbek shaxmatchilari partiyalari.
  chessRounds: integer("chess_rounds", { mode: "boolean" }).notNull().default(true),
  chessUzb: integer("chess_uzb", { mode: "boolean" }).notNull().default(true),
  // MMA: UFC va Octagon turnirlari (1 soat oldin, natijalar) va UFC'da har bir jang natijasi.
  mmaUfc: integer("mma_ufc", { mode: "boolean" }).notNull().default(true),
  mmaPfl: integer("mma_pfl", { mode: "boolean" }).notNull().default(true),
  mmaBoxing: integer("mma_boxing", { mode: "boolean" }).notNull().default(true),
  mmaOctagon: integer("mma_octagon", { mode: "boolean" }).notNull().default(true),
  mmaFights: integer("mma_fights", { mode: "boolean" }).notNull().default(true),
  // Tarjima kinolar (asilmedia, uzmovi, uzfilms, kinoxit): kino va multfilmlar, seriallar.
  movieFilms: integer("movie_films", { mode: "boolean" }).notNull().default(true),
  movieSerials: integer("movie_serials", { mode: "boolean" }).notNull().default(true),
  // YouTube: qo'shilgan kanallarning Shorts videolari ham (oddiy videolar — har doim).
  youtubeShorts: integer("youtube_shorts", { mode: "boolean" }).notNull().default(false),
  // Botni bloklagan — xabar yuborilmaydi (/start bosilsa qayta yoqiladi).
  blocked: integer("blocked", { mode: "boolean" }).notNull().default(false),
  createdAt: createdAt(),
});

export const teams = sqliteTable("teams", {
  // football-data.org id.
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
  shortName: text("short_name").notNull(),
  tla: text("tla"),
  crest: text("crest"),
  league: text("league").$type<League>(),
  // Davlat (inglizcha nomi: "Portugal") — bayroq uchun.
  country: text("country"),
});

// API statuslari: SCHEDULED, TIMED, IN_PLAY, PAUSED, FINISHED, SUSPENDED, POSTPONED, CANCELLED, AWARDED.
export const matches = sqliteTable(
  "matches",
  {
    // football-data.org id.
    id: integer("id").primaryKey(),
    league: text("league").$type<League>().notNull(),
    matchday: integer("matchday"),
    kickoff: integer("kickoff", { mode: "timestamp_ms" }).notNull(),
    status: text("status").notNull(),
    homeId: integer("home_id"),
    awayId: integer("away_id"),
    homeName: text("home_name").notNull(),
    awayName: text("away_name").notNull(),
    // Jamoalar davlati (teams.country) — bayroq uchun.
    homeCountry: text("home_country"),
    awayCountry: text("away_country"),
    homeScore: integer("home_score"),
    awayScore: integer("away_score"),
    // Yuborilgan xabarlar: har biri bir marta ketadi (shartli yangilanadi).
    soonSent: integer("soon_sent", { mode: "boolean" }).notNull().default(false),
    startSent: integer("start_sent", { mode: "boolean" }).notNull().default(false),
    endSent: integer("end_sent", { mode: "boolean" }).notNull().default(false),
    // Tarkiblar xabari (API-Football ulangan bo'lsa).
    lineupSent: integer("lineup_sent", { mode: "boolean" }).notNull().default(false),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
  },
  (t) => [index("matches_kickoff").on(t.kickoff)],
);

// Turnir jadvallari keshi (API so'rovlarini tejash uchun).
export const standings = sqliteTable("standings", {
  league: text("league").$type<League>().primaryKey(),
  table: text("table", { mode: "json" }).$type<StandingRow[]>().notNull(),
  fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull(),
});

// Turli belgilar: oxirgi to'liq yangilanish vaqti va h.k.
export const kv = sqliteTable("kv", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

// ---- CS2 (PandaScore) ---------------------------------------------------------

export const csTeams = sqliteTable("cs_teams", {
  // PandaScore id.
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
  acronym: text("acronym"),
  logo: text("logo"),
  location: text("location"),
});

export type CsGameRow = { position: number; status: string; winnerId: number | null; map: string | null };

// Statuslar: not_started, running, finished, canceled, postponed.
export const csMatches = sqliteTable(
  "cs_matches",
  {
    // PandaScore id.
    id: integer("id").primaryKey(),
    tournamentId: integer("tournament_id").notNull(),
    // "IEM Cologne 2026" (liga + seriya) va turnir bosqichi ("Playoffs", "Group A").
    eventName: text("event_name").notNull(),
    tournamentName: text("tournament_name").notNull(),
    tier: text("tier").$type<CsTier>().notNull(),
    // O'yin nomidagi bosqich: "Grand final", "Upper bracket semifinal 1".
    stage: text("stage"),
    bestOf: integer("best_of").notNull(),
    kickoff: integer("kickoff", { mode: "timestamp_ms" }).notNull(),
    beginAt: integer("begin_at", { mode: "timestamp_ms" }),
    endAt: integer("end_at", { mode: "timestamp_ms" }),
    status: text("status").notNull(),
    team1Id: integer("team1_id"),
    team2Id: integer("team2_id"),
    team1Name: text("team1_name").notNull(),
    team2Name: text("team2_name").notNull(),
    // Jamoalar davlati (PandaScore: "UA", "DK") — bayroq uchun.
    team1Location: text("team1_location"),
    team2Location: text("team2_location"),
    // Yutilgan xaritalar soni.
    score1: integer("score1"),
    score2: integer("score2"),
    winnerId: integer("winner_id"),
    games: text("games", { mode: "json" }).$type<CsGameRow[]>().notNull().default(sql`'[]'`),
    stream: text("stream"),
    soonSent: integer("soon_sent", { mode: "boolean" }).notNull().default(false),
    startSent: integer("start_sent", { mode: "boolean" }).notNull().default(false),
    endSent: integer("end_sent", { mode: "boolean" }).notNull().default(false),
    // Natijasi yuborilgan (yoki o'tkazib yuborilgan) tugagan xaritalar soni.
    mapsSent: integer("maps_sent").notNull().default(0),
    // Boshlanishi qayd etilgan eng katta xarita raqami.
    mapsStarted: integer("maps_started").notNull().default(0),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
  },
  (t) => [index("cs_matches_kickoff").on(t.kickoff)],
);

// Tashqi API javoblari keshi (PandaScore — "tournaments", "team:…"; Lichess — "chess:…";
// futbol jamoasi profili — "football-team:…") va
// kutilayotgan xabar tahrirlari ("edit:…").
export const csCache = sqliteTable("cs_cache", {
  key: text("key").primaryKey(),
  data: text("data", { mode: "json" }).notNull(),
  fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull(),
});

// Bir marta bajariladigan voqealar (shaxmat: "round:…", "game:…", "live:…" — kuzatilgan jonli partiya).
export const chessEvents = sqliteTable("chess_events", {
  key: text("key").primaryKey(),
  createdAt: createdAt(),
});

// Bir marta bajariladigan MMA voqealari ("soon:…", "fight:…", "end:…").
export const mmaEvents = sqliteTable("mma_events", {
  key: text("key").primaryKey(),
  createdAt: createdAt(),
});

// ---- Yangiliklar (RSS) --------------------------------------------------------

export const news = sqliteTable(
  "news",
  {
    // RSS guid (bo'lmasa — havola).
    id: text("id").primaryKey(),
    kind: text("kind").$type<"football" | "cs" | "chess">().notNull(),
    // O'zbekcha (lotin) sarlavha va qisqa mazmun.
    title: text("title").notNull(),
    summary: text("summary"),
    link: text("link").notNull(),
    publishedAt: integer("published_at", { mode: "timestamp_ms" }).notNull(),
    sent: integer("sent", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("news_published").on(t.publishedAt)],
);

// ---- Tarjima kinolar (RSS) ----------------------------------------------------

export const movies = sqliteTable(
  "movies",
  {
    // RSS guid (bo'lmasa — havola).
    id: text("id").primaryKey(),
    // Sayt: "asilmedia.org".
    source: text("source").notNull(),
    kind: text("kind").$type<"film" | "serial" | "cartoon">().notNull(),
    // Reklama so'zlarisiz nom ("Mangust / Aybsiz qochoq") va saytlararo takrorni aniqlash kaliti.
    title: text("title").notNull(),
    key: text("key").notNull(),
    year: integer("year"),
    summary: text("summary"),
    poster: text("poster"),
    link: text("link").notNull(),
    publishedAt: integer("published_at", { mode: "timestamp_ms" }).notNull(),
    sent: integer("sent", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("movies_published").on(t.publishedAt), index("movies_key").on(t.key)],
);

// ---- YouTube kanallar (RSS) ---------------------------------------------------

// Mini App'da qo'shilgan kanallar.
export const youtubeChannels = sqliteTable("youtube_channels", {
  // Kanal id: "UCX6OQ3DkcsbYNE6H8uQQuVA".
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  avatar: text("avatar"),
  createdAt: createdAt(),
});

export const youtubeVideos = sqliteTable(
  "youtube_videos",
  {
    // Video id: "dQw4w9WgXcQ".
    id: text("id").primaryKey(),
    channelId: text("channel_id").notNull(),
    title: text("title").notNull(),
    link: text("link").notNull(),
    thumbnail: text("thumbnail"),
    short: integer("short", { mode: "boolean" }).notNull().default(false),
    publishedAt: integer("published_at", { mode: "timestamp_ms" }).notNull(),
    sent: integer("sent", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("youtube_videos_channel").on(t.channelId)],
);

export type StandingRow = {
  position: number;
  teamId: number;
  name: string;
  shortName: string;
  tla: string | null;
  crest: string | null;
  played: number;
  won: number;
  draw: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  form: string | null;
  /** Guruh (AFC: "Sharq zonasi"); bitta jadvalda — null. */
  group?: string | null;
};

export type User = typeof users.$inferSelect;
export type Team = typeof teams.$inferSelect;
export type Match = typeof matches.$inferSelect;
export type CsMatch = typeof csMatches.$inferSelect;
export type CsTeam = typeof csTeams.$inferSelect;
export type News = typeof news.$inferSelect;
export type Movie = typeof movies.$inferSelect;
export type YoutubeChannel = typeof youtubeChannels.$inferSelect;
export type YoutubeVideo = typeof youtubeVideos.$inferSelect;
