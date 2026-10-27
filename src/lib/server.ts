import "server-only";
import type { User } from "./db";
import { validateInitData, type TelegramUser } from "./telegram-auth";
import { resolveOwner } from "./users";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function authenticate(request: Request): TelegramUser {
  const header = request.headers.get("authorization") ?? "";
  const initData = header.startsWith("tma ") ? header.slice(4) : "";
  const botToken = process.env.BOT_TOKEN;

  if (initData && botToken) {
    const user = validateInitData(initData, botToken);
    if (!user) throw new HttpError(401, "Telegram ma'lumotlari yaroqsiz");
    return user;
  }

  // Ilova faqat Telegram ichida ishlaydi (lokal ishlab chiqishda ham).
  throw new HttpError(
    401,
    botToken ? "Ilovani Telegram bot orqali oching" : "Serverda BOT_TOKEN sozlanmagan",
  );
}

/** So'rov egasini qaytaradi; bot egasi bo'lmasa — 403. */
export async function getUser(request: Request): Promise<User> {
  const user = await resolveOwner(authenticate(request));
  if (!user) throw new HttpError(403, "🔒 Bu shaxsiy bot");
  return user;
}

type Handler<C> = (request: Request, ctx: C) => Promise<Response>;

/** Xatolarni JSON javobga aylantiradi. */
export function route<C>(handler: Handler<C>): Handler<C> {
  return async (request, ctx) => {
    try {
      return await handler(request, ctx);
    } catch (err) {
      if (err instanceof HttpError) {
        return Response.json({ error: err.message }, { status: err.status });
      }
      console.error(err);
      return Response.json({ error: "Serverda xatolik" }, { status: 500 });
    }
  };
}

export async function readJson<T = Record<string, unknown>>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new HttpError(400, "Noto'g'ri so'rov");
  }
}

/** Cron va webhook so'rovlari uchun BOT_SECRET tekshiruvi. */
export function checkSecret(request: Request, provided?: string | null) {
  const secret = process.env.BOT_SECRET;
  const value =
    provided ??
    request.headers.get("authorization")?.replace(/^Bearer /, "") ??
    new URL(request.url).searchParams.get("secret");
  if (!secret || value !== secret) throw new HttpError(401, "Ruxsat yo'q");
}

/** Mini App'ga yuboriladigan sozlamalar. */
export function settingsOf(user: User) {
  return {
    leagues: user.leagues,
    favorites: user.favorites,
    notifySoon: user.notifySoon,
    notifyStart: user.notifyStart,
    notifyEnd: user.notifyEnd,
    onlyFavorites: user.onlyFavorites,
    csTiers: user.csTiers,
    csFavorites: user.csFavorites,
    csNotifyMaps: user.csNotifyMaps,
    csNotifyMapStart: user.csNotifyMapStart,
    newsFootball: user.newsFootball,
    newsCs: user.newsCs,
    newsChess: user.newsChess,
    chessRounds: user.chessRounds,
    chessUzb: user.chessUzb,
    mmaUfc: user.mmaUfc,
    mmaPfl: user.mmaPfl,
    mmaBoxing: user.mmaBoxing,
    mmaOctagon: user.mmaOctagon,
    mmaFights: user.mmaFights,
    movieFilms: user.movieFilms,
    movieSerials: user.movieSerials,
    youtubeShorts: user.youtubeShorts,
  };
}
