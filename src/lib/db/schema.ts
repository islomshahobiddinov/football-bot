import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);

// Top-5 chempionat va Chempionlar ligasi (football-data.org kodlari).
export const LEAGUES = ["PL", "PD", "SA", "BL1", "FL1", "CL"] as const;
export type League = (typeof LEAGUES)[number];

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
    .default(sql`'["PL","PD","SA","BL1","FL1","CL"]'`),
  // Sevimli jamoalar (football-data.org team id).
  favorites: text("favorites", { mode: "json" }).$type<number[]>().notNull().default(sql`'[]'`),
  // Xabarlar: 1 soat oldin, boshlanganda, tugaganda.
  notifySoon: integer("notify_soon", { mode: "boolean" }).notNull().default(true),
  notifyStart: integer("notify_start", { mode: "boolean" }).notNull().default(true),
  notifyEnd: integer("notify_end", { mode: "boolean" }).notNull().default(true),
  // Xabarlar faqat sevimli jamoalar o'yinlari uchun.
  onlyFavorites: integer("only_favorites", { mode: "boolean" }).notNull().default(false),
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
};

export type User = typeof users.$inferSelect;
export type Team = typeof teams.$inferSelect;
export type Match = typeof matches.$inferSelect;
