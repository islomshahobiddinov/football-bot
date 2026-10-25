import { runTick } from "@/lib/scheduler";
import { checkSecret, route } from "@/lib/server";

// Serverless hosting uchun: tashqi cron (masalan cron-job.org) har daqiqada chaqiradi.
// GET /api/cron?secret=BOT_SECRET yoki "Authorization: Bearer BOT_SECRET".
export const GET = route(async (request) => {
  checkSecret(request);
  return Response.json({ ok: true, sent: await runTick() });
});
