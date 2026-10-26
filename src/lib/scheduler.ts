import { refreshCs } from "./cs";
import { runCsNotifications } from "./cs-notifications";
import { refreshMatches } from "./matches";
import { runNotifications } from "./notifications";

/** Bitta qadam: futbol va CS2 o'yinlarini yangilash, so'ng vaqti kelgan xabarlarni yuborish. */
export async function runTick(): Promise<number> {
  try {
    await refreshMatches();
  } catch (err) {
    // API ishlamasa ham bazadagi jadval bo'yicha "1 soat oldin" xabarlari ketaveradi.
    console.error("O'yinlarni yangilash xatosi:", err);
  }
  try {
    await refreshCs();
  } catch (err) {
    console.error("CS2 o'yinlarini yangilash xatosi:", err);
  }
  const sent = await runNotifications();
  try {
    return sent + (await runCsNotifications());
  } catch (err) {
    console.error("CS2 xabarlari xatosi:", err);
    return sent;
  }
}
