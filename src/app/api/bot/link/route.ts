import { tg } from "@/lib/bot";
import { route } from "@/lib/server";

let cached: string | null = null;

// Telegram'dan tashqarida ochilganda "Botni ochish" havolasi uchun (ochiq ma'lumot).
export const GET = route(async () => {
  cached ??= (await tg<{ username: string }>("getMe"))?.username ?? null;
  return Response.json({ url: cached ? `https://t.me/${cached}` : null });
});
