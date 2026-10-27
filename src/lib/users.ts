import { count, eq } from "drizzle-orm";
import { db, ensureSchema, LEAGUES, users, type League, type User } from "./db";
import { CS_TIERS, type CsTier } from "./format";

export type TelegramProfile = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
};

/** OWNER_TELEGRAM_ID — botning yagona egasi (bo'sh bo'lsa — birinchi /start bosgan odam). */
export function ownerTelegramId(): string | null {
  return process.env.OWNER_TELEGRAM_ID?.trim() || null;
}

/**
 * Bot faqat egasi uchun ishlaydi: OWNER_TELEGRAM_ID, u bo'sh bo'lsa — botni birinchi ochgan
 * foydalanuvchi. Boshqalar uchun null qaytaradi.
 */
export async function resolveOwner(profile: TelegramProfile): Promise<User | null> {
  await ensureSchema();
  const telegramId = String(profile.id);
  const fullName = [profile.first_name, profile.last_name].filter(Boolean).join(" ") || null;
  const username = profile.username ?? null;

  const existing = await db.query.users.findFirst({ where: eq(users.telegramId, telegramId) });
  const owner = ownerTelegramId();
  const allowed = owner
    ? telegramId === owner
    : !!existing || (await db.select({ n: count() }).from(users))[0].n === 0;
  if (!allowed) return null;

  if (existing) {
    if (existing.fullName !== fullName || existing.username !== username) {
      await db.update(users).set({ fullName, username }).where(eq(users.id, existing.id));
    }
    return { ...existing, fullName, username };
  }

  const [created] = await db
    .insert(users)
    .values({ telegramId, fullName, username })
    .onConflictDoNothing()
    .returning();
  return created ?? (await db.query.users.findFirst({ where: eq(users.telegramId, telegramId) }))!;
}

export type SettingsPatch = Partial<
  Pick<
    User,
    | "leagues"
    | "favorites"
    | "notifySoon"
    | "notifyStart"
    | "notifyEnd"
    | "onlyFavorites"
    | "blocked"
    | "csTiers"
    | "csFavorites"
    | "csNotifyMaps"
    | "csNotifyMapStart"
    | "newsFootball"
    | "newsCs"
    | "newsChess"
    | "chessRounds"
    | "chessUzb"
    | "mmaUfc"
    | "mmaPfl"
    | "mmaBoxing"
    | "mmaOctagon"
    | "mmaFights"
    | "movieFilms"
    | "movieSerials"
    | "youtubeShorts"
  >
>;

export async function updateUser(user: User, patch: SettingsPatch): Promise<User> {
  const [updated] = await db.update(users).set(patch).where(eq(users.id, user.id)).returning();
  return updated;
}

/** Ligalarni standart tartibda saqlaydi. */
export function toggleLeague(list: readonly League[], league: League): League[] {
  const set = new Set(list);
  if (set.has(league)) set.delete(league);
  else set.add(league);
  return LEAGUES.filter((l) => set.has(l));
}

/** CS2 turnir darajalarini standart tartibda saqlaydi. */
export function toggleCsTier(list: readonly CsTier[], tier: CsTier): CsTier[] {
  const set = new Set(list);
  if (set.has(tier)) set.delete(tier);
  else set.add(tier);
  return CS_TIERS.filter((t) => set.has(t));
}

export function toggleFavorite(list: readonly number[], teamId: number): number[] {
  return list.includes(teamId) ? list.filter((id) => id !== teamId) : [...list, teamId];
}

export function isLeague(value: unknown): value is League {
  return (LEAGUES as readonly unknown[]).includes(value);
}
