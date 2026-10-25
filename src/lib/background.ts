import { botMode, configureBot, tg } from "./bot";
import { handleUpdate, type Update } from "./bot-handlers";
import { runTick } from "./scheduler";

const TICK_MS = 60_000;

const globalForBg = globalThis as unknown as { footballBotStarted?: boolean; tickRunning?: boolean };

/** Server ishga tushganda: o'yinlarni yangilash/xabarlar taymeri va (kerak bo'lsa) bot polling. */
export function startBackground() {
  if (globalForBg.footballBotStarted) return;
  globalForBg.footballBotStarted = true;

  if (process.env.RUN_SCHEDULER !== "false") {
    const tick = async () => {
      // Oldingi qadam (masalan API cheklovi kutilayotgan bo'lsa) tugamagan bo'lsa — o'tkazib yuboriladi.
      if (globalForBg.tickRunning) return;
      globalForBg.tickRunning = true;
      try {
        await runTick();
      } catch (err) {
        console.error("Rejalashtiruvchi xatosi:", err);
      } finally {
        globalForBg.tickRunning = false;
      }
    };
    setTimeout(tick, 2000);
    setInterval(tick, TICK_MS);
    console.log("⏰ O'yinlar rejalashtiruvchisi ishga tushdi");
  }

  if (process.env.BOT_TOKEN && botMode() === "polling") {
    void poll();
  }
}

async function poll() {
  // Webhook o'rnatilgan bo'lsa getUpdates ishlamaydi.
  await tg("deleteWebhook");
  await configureBot();
  console.log("🤖 Bot polling rejimida ishga tushdi");
  let offset = 0;
  for (;;) {
    const updates = await tg<Update[]>(
      "getUpdates",
      { offset, timeout: 25, allowed_updates: ["message", "callback_query"] },
      35_000,
    );
    if (!updates) {
      await new Promise((r) => setTimeout(r, 5000));
      continue;
    }
    for (const update of updates) {
      offset = update.update_id + 1;
      await handleUpdate(update);
    }
  }
}
