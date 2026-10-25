import { botMode, configureBot, tg } from "@/lib/bot";
import { checkSecret, HttpError, route } from "@/lib/server";

// Deploy'dan keyin bir marta ochiladi: /api/bot/setup?secret=BOT_SECRET
// Webhook, buyruqlar ro'yxati va menyu tugmasini o'rnatadi.
export const GET = route(async (request) => {
  if (!process.env.BOT_TOKEN) throw new HttpError(500, "Serverda BOT_TOKEN sozlanmagan");
  if (!process.env.BOT_SECRET) throw new HttpError(500, "Serverda BOT_SECRET sozlanmagan");
  checkSecret(request);
  // APP_URL berilmagan bo'lsa, so'rov kelgan manzil olinadi.
  const appUrl = (process.env.APP_URL || new URL(request.url).origin).replace(/\/$/, "");
  if (!appUrl.startsWith("https://")) {
    throw new HttpError(400, "APP_URL https:// bilan boshlanishi kerak");
  }
  if (!process.env.APP_URL) process.env.APP_URL = appUrl;
  const webhook =
    botMode() === "webhook"
      ? await tg("setWebhook", {
          url: `${appUrl}/api/bot/webhook`,
          secret_token: process.env.BOT_SECRET,
          allowed_updates: ["message", "callback_query"],
        })
      : "BOT_MODE=polling — webhook o'rnatilmadi";
  await configureBot();
  return Response.json({ ok: true, appUrl, webhook });
});
