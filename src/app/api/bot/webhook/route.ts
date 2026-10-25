import { handleUpdate, type Update } from "@/lib/bot-handlers";
import { checkSecret, readJson, route } from "@/lib/server";

// BOT_MODE=webhook bo'lganda Telegram yangilanishlarni shu yerga yuboradi.
export const POST = route(async (request) => {
  checkSecret(request, request.headers.get("x-telegram-bot-api-secret-token") ?? "");
  await handleUpdate(await readJson<Update>(request));
  return Response.json({ ok: true });
});
