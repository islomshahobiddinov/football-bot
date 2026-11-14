import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL UNIQUE,
  username TEXT,
  full_name TEXT,
  leagues TEXT NOT NULL DEFAULT '["PL","PD","SA","BL1","FL1","CL","EL","ECL","ACL","UNL"]',
  favorites TEXT NOT NULL DEFAULT '[]',
  notify_soon INTEGER NOT NULL DEFAULT 1,
  notify_start INTEGER NOT NULL DEFAULT 1,
  notify_end INTEGER NOT NULL DEFAULT 1,
  only_favorites INTEGER NOT NULL DEFAULT 0,
  cs_tiers TEXT NOT NULL DEFAULT '["s","a"]',
  cs_favorites TEXT NOT NULL DEFAULT '[]',
  cs_notify_maps INTEGER NOT NULL DEFAULT 1,
  cs_notify_map_start INTEGER NOT NULL DEFAULT 1,
  news_football INTEGER NOT NULL DEFAULT 1,
  news_cs INTEGER NOT NULL DEFAULT 1,
  news_chess INTEGER NOT NULL DEFAULT 1,
  chess_rounds INTEGER NOT NULL DEFAULT 1,
  chess_uzb INTEGER NOT NULL DEFAULT 1,
  mma_ufc INTEGER NOT NULL DEFAULT 1,
  mma_pfl INTEGER NOT NULL DEFAULT 1,
  mma_boxing INTEGER NOT NULL DEFAULT 1,
  mma_octagon INTEGER NOT NULL DEFAULT 1,
  mma_fights INTEGER NOT NULL DEFAULT 1,
  movie_films INTEGER NOT NULL DEFAULT 1,
  movie_serials INTEGER NOT NULL DEFAULT 1,
  youtube_shorts INTEGER NOT NULL DEFAULT 0,
  blocked INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  tla TEXT,
  crest TEXT,
  league TEXT,
  country TEXT
);
CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY,
  league TEXT NOT NULL,
  matchday INTEGER,
  kickoff INTEGER NOT NULL,
  status TEXT NOT NULL,
  home_id INTEGER,
  away_id INTEGER,
  home_name TEXT NOT NULL,
  away_name TEXT NOT NULL,
  home_country TEXT,
  away_country TEXT,
  home_score INTEGER,
  away_score INTEGER,
  soon_sent INTEGER NOT NULL DEFAULT 0,
  start_sent INTEGER NOT NULL DEFAULT 0,
  end_sent INTEGER NOT NULL DEFAULT 0,
  lineup_sent INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS matches_kickoff ON matches(kickoff);
CREATE TABLE IF NOT EXISTS standings (
  league TEXT PRIMARY KEY,
  "table" TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cs_teams (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  acronym TEXT,
  logo TEXT,
  location TEXT
);
CREATE TABLE IF NOT EXISTS cs_matches (
  id INTEGER PRIMARY KEY,
  tournament_id INTEGER NOT NULL,
  event_name TEXT NOT NULL,
  tournament_name TEXT NOT NULL,
  tier TEXT NOT NULL,
  stage TEXT,
  best_of INTEGER NOT NULL,
  kickoff INTEGER NOT NULL,
  begin_at INTEGER,
  end_at INTEGER,
  status TEXT NOT NULL,
  team1_id INTEGER,
  team2_id INTEGER,
  team1_name TEXT NOT NULL,
  team2_name TEXT NOT NULL,
  team1_location TEXT,
  team2_location TEXT,
  score1 INTEGER,
  score2 INTEGER,
  winner_id INTEGER,
  games TEXT NOT NULL DEFAULT '[]',
  stream TEXT,
  soon_sent INTEGER NOT NULL DEFAULT 0,
  start_sent INTEGER NOT NULL DEFAULT 0,
  end_sent INTEGER NOT NULL DEFAULT 0,
  maps_sent INTEGER NOT NULL DEFAULT 0,
  maps_started INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS cs_matches_kickoff ON cs_matches(kickoff);
CREATE TABLE IF NOT EXISTS cs_cache (
  key TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS news (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT,
  link TEXT NOT NULL,
  published_at INTEGER NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS news_published ON news(published_at);
CREATE TABLE IF NOT EXISTS movies (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  key TEXT NOT NULL,
  year INTEGER,
  summary TEXT,
  poster TEXT,
  link TEXT NOT NULL,
  published_at INTEGER NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS movies_published ON movies(published_at);
CREATE INDEX IF NOT EXISTS movies_key ON movies(key);
CREATE TABLE IF NOT EXISTS youtube_channels (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  avatar TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE TABLE IF NOT EXISTS youtube_videos (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  title TEXT NOT NULL,
  link TEXT NOT NULL,
  thumbnail TEXT,
  short INTEGER NOT NULL DEFAULT 0,
  published_at INTEGER NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS youtube_videos_channel ON youtube_videos(channel_id);
CREATE TABLE IF NOT EXISTS chess_events (
  key TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE TABLE IF NOT EXISTS mma_events (
  key TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
`;

function makeClient(): Client {
  return createClient({
    url: process.env.DATABASE_URL ?? "file:local.db",
    authToken: process.env.DATABASE_AUTH_TOKEN,
  });
}

// Dev rejimida hot-reload paytida ulanishlar ko'payib ketmasligi uchun.
const globalForDb = globalThis as unknown as {
  libsql?: Client;
  schemaReady?: Promise<void>;
};

const client = globalForDb.libsql ?? makeClient();
globalForDb.libsql = client;

export const db = drizzle(client, { schema });

async function migrate() {
  await client.executeMultiple(SCHEMA_SQL);
  // Tarkiblar xabari keyinroq qo'shildi: eski bazalarga ustun qo'shiladi.
  const columns = await client.execute("PRAGMA table_info(matches)");
  if (!columns.rows.some((c) => c.name === "lineup_sent")) {
    await client.execute("ALTER TABLE matches ADD COLUMN lineup_sent INTEGER NOT NULL DEFAULT 0");
  }
  // Jamoalar davlati (bayroqlar) keyinroq qo'shildi.
  if (!columns.rows.some((c) => c.name === "home_country")) {
    await client.batch([
      "ALTER TABLE matches ADD COLUMN home_country TEXT",
      "ALTER TABLE matches ADD COLUMN away_country TEXT",
    ]);
  }
  const teamColumns = await client.execute("PRAGMA table_info(teams)");
  if (!teamColumns.rows.some((c) => c.name === "country")) {
    await client.execute("ALTER TABLE teams ADD COLUMN country TEXT");
  }
  // CS2 keyinroq qo'shildi: eski bazalarga sozlama ustunlari qo'shiladi.
  const userColumns = await client.execute("PRAGMA table_info(users)");
  if (!userColumns.rows.some((c) => c.name === "cs_tiers")) {
    await client.batch([
      `ALTER TABLE users ADD COLUMN cs_tiers TEXT NOT NULL DEFAULT '["s","a"]'`,
      "ALTER TABLE users ADD COLUMN cs_favorites TEXT NOT NULL DEFAULT '[]'",
    ]);
  }
  // Har bir xarita natijasi xabari keyinroq qo'shildi.
  if (!userColumns.rows.some((c) => c.name === "cs_notify_maps")) {
    await client.execute("ALTER TABLE users ADD COLUMN cs_notify_maps INTEGER NOT NULL DEFAULT 1");
  }
  // Yangiliklar keyinroq qo'shildi.
  if (!userColumns.rows.some((c) => c.name === "news_football")) {
    await client.batch([
      "ALTER TABLE users ADD COLUMN news_football INTEGER NOT NULL DEFAULT 1",
      "ALTER TABLE users ADD COLUMN news_cs INTEGER NOT NULL DEFAULT 1",
    ]);
  }
  if (!userColumns.rows.some((c) => c.name === "news_chess")) {
    await client.execute("ALTER TABLE users ADD COLUMN news_chess INTEGER NOT NULL DEFAULT 1");
  }
  if (!userColumns.rows.some((c) => c.name === "chess_rounds")) {
    await client.batch([
      "ALTER TABLE users ADD COLUMN chess_rounds INTEGER NOT NULL DEFAULT 1",
      "ALTER TABLE users ADD COLUMN chess_uzb INTEGER NOT NULL DEFAULT 1",
    ]);
  }
  if (!userColumns.rows.some((c) => c.name === "cs_notify_map_start")) {
    await client.execute("ALTER TABLE users ADD COLUMN cs_notify_map_start INTEGER NOT NULL DEFAULT 1");
  }
  // MMA keyinroq qo'shildi.
  if (!userColumns.rows.some((c) => c.name === "mma_ufc")) {
    await client.batch([
      "ALTER TABLE users ADD COLUMN mma_ufc INTEGER NOT NULL DEFAULT 1",
      "ALTER TABLE users ADD COLUMN mma_octagon INTEGER NOT NULL DEFAULT 1",
      "ALTER TABLE users ADD COLUMN mma_fights INTEGER NOT NULL DEFAULT 1",
    ]);
  }
  if (!userColumns.rows.some((c) => c.name === "mma_pfl")) {
    await client.execute("ALTER TABLE users ADD COLUMN mma_pfl INTEGER NOT NULL DEFAULT 1");
  }
  if (!userColumns.rows.some((c) => c.name === "mma_boxing")) {
    await client.execute("ALTER TABLE users ADD COLUMN mma_boxing INTEGER NOT NULL DEFAULT 1");
  }
  // Tarjima kinolar keyinroq qo'shildi.
  if (!userColumns.rows.some((c) => c.name === "movie_films")) {
    await client.batch([
      "ALTER TABLE users ADD COLUMN movie_films INTEGER NOT NULL DEFAULT 1",
      "ALTER TABLE users ADD COLUMN movie_serials INTEGER NOT NULL DEFAULT 1",
    ]);
  }
  // YouTube keyinroq qo'shildi.
  if (!userColumns.rows.some((c) => c.name === "youtube_shorts")) {
    await client.execute("ALTER TABLE users ADD COLUMN youtube_shorts INTEGER NOT NULL DEFAULT 0");
  }
  const csColumns = await client.execute("PRAGMA table_info(cs_matches)");
  if (!csColumns.rows.some((c) => c.name === "maps_sent")) {
    await client.execute("ALTER TABLE cs_matches ADD COLUMN maps_sent INTEGER NOT NULL DEFAULT 0");
  }
  // Xarita boshlanishi xabari keyinroq qo'shildi.
  if (!csColumns.rows.some((c) => c.name === "maps_started")) {
    await client.execute("ALTER TABLE cs_matches ADD COLUMN maps_started INTEGER NOT NULL DEFAULT 0");
  }
  if (!csColumns.rows.some((c) => c.name === "team1_location")) {
    await client.batch([
      "ALTER TABLE cs_matches ADD COLUMN team1_location TEXT",
      "ALTER TABLE cs_matches ADD COLUMN team2_location TEXT",
    ]);
  }
  // Keyinroq qo'shilgan turnirlar (Chempionlar ligasi; Yevropa, Konferensiyalar, AFC va Millatlar ligalari)
  // avvalgi foydalanuvchilarga bir marta yoqiladi.
  for (const code of ["CL", "EL", "ECL", "ACL", "UNL"]) {
    const added = await client.execute({ sql: "SELECT 1 FROM kv WHERE key = ?", args: [`migration:${code}`] });
    if (added.rows.length) continue;
    await client.batch([
      {
        sql: `UPDATE users SET leagues = json_insert(leagues, '$[#]', ?)
                WHERE NOT EXISTS (SELECT 1 FROM json_each(users.leagues) WHERE value = ?)`,
        args: [code, code],
      },
      { sql: "INSERT OR IGNORE INTO kv (key, value) VALUES (?, '1')", args: [`migration:${code}`] },
    ]);
  }
}

/** Jadvallar mavjudligini ta'minlaydi (har bir jarayonda bir marta). */
export function ensureSchema(): Promise<void> {
  globalForDb.schemaReady ??= migrate()
    .catch((err) => {
      globalForDb.schemaReady = undefined;
      throw err;
    });
  return globalForDb.schemaReady;
}

export * from "./schema";
