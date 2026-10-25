import { refreshMatches } from "./matches";
import { runNotifications } from "./notifications";

/** Bitta qadam: o'yinlarni yangilash, so'ng vaqti kelgan xabarlarni yuborish. */
export async function runTick(): Promise<number> {
  try {
    await refreshMatches();
  } catch (err) {
    // API ishlamasa ham bazadagi jadval bo'yicha "1 soat oldin" xabarlari ketaveradi.
    console.error("O'yinlarni yangilash xatosi:", err);
  }
  return runNotifications();
}
