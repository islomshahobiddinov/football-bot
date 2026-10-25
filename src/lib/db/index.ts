import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL UNIQUE,
  username TEXT,
  full_name TEXT,
  leagues TEXT NOT NULL DEFAULT '["PL","PD","SA","BL1","FL1","CL"]',
  favorites TEXT NOT NULL DEFAULT '[]',
  notify_soon INTEGER NOT NULL DEFAULT 1,
  notify_start INTEGER NOT NULL DEFAULT 1,
  notify_end INTEGER NOT NULL DEFAULT 1,
  only_favorites INTEGER NOT NULL DEFAULT 0,
  blocked INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  tla TEXT,
  crest TEXT,
  league TEXT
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
  // Chempionlar ligasi keyinroq qo'shildi: avvalgi foydalanuvchilarga bir marta yoqiladi.
  const added = await client.execute("SELECT 1 FROM kv WHERE key = 'migration:CL'");
  if (!added.rows.length) {
    await client.batch([
      `UPDATE users SET leagues = json_insert(leagues, '$[#]', 'CL')
         WHERE NOT EXISTS (SELECT 1 FROM json_each(users.leagues) WHERE value = 'CL')`,
      "INSERT OR IGNORE INTO kv (key, value) VALUES ('migration:CL', '1')",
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
